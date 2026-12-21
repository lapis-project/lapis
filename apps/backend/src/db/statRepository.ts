import { sql } from "kysely";

import { db } from "./connect.ts";

export interface StatProjectInfo {
	id: number;
	project_name: string | null;
	main_project_id: number | null;
}

export type AgeBucketRecord = Record<`bucket_${number}_${number}`, number>;

export interface AgeBucketResult {
	buckets: AgeBucketRecord;
	unknown: number;
}

export interface StatCountEntry {
	total: number;
}

export interface StatGenderEntry {
	gender: string;
	total: number;
}

export interface StatSurveyConductedEntry {
	round: number;
	total: number;
}

export interface StatData {
	gender: Array<StatGenderEntry>;
	response: Array<StatCountEntry>;
	place: Array<StatCountEntry>;
	phen: Array<StatCountEntry>;
	inf: Array<StatCountEntry>;
	survey: Array<StatCountEntry>;
	survey_conducted: Array<StatSurveyConductedEntry>;
}

export async function getProjectById(projectId: number): Promise<StatProjectInfo | undefined> {
	return await db
		.selectFrom("project")
		.select(["id", "project_name", "main_project_id"])
		.where("id", "=", projectId)
		.executeTakeFirst();
}

export async function getProjectTranscriptInstanceIds(projectId: number): Promise<Array<number>> {
	const rows = await db
		.selectFrom("project")
		.innerJoin("project_survey", "project_survey.project_id", "project.id")
		.innerJoin("survey_conducted", "survey_conducted.survey_id", "project_survey.survey_id")
		.where((eb) =>
			eb.or([eb("project.id", "=", projectId), eb("project.main_project_id", "=", projectId)]),
		)
		.where("survey_conducted.instance_id", "is not", null)
		.select("survey_conducted.instance_id")
		.distinct()
		.orderBy("survey_conducted.instance_id")
		.execute();

	return rows.map((row) => row.instance_id).filter((id): id is number => id !== null);
}

export async function getAgeBuckets(
	projectId: number,
	bucketBorders: ReadonlyArray<number>,
): Promise<AgeBucketResult> {
	const bucketDefs: Array<{ key: `bucket_${number}_${number}`; lower: number; upper: number }> = [];
	let lowerAgeLimit = 0;
	for (const upperAgeLimit of bucketBorders) {
		bucketDefs.push({
			key: `bucket_${lowerAgeLimit}_${upperAgeLimit}`,
			lower: lowerAgeLimit,
			upper: upperAgeLimit,
		});
		lowerAgeLimit = upperAgeLimit;
	}

	const row = (await db
		.with("project_surveys", (qb) =>
			qb
				.selectFrom("project")
				.innerJoin("project_survey", "project_survey.project_id", "project.id")
				.where((eb) =>
					eb.or([eb("project.id", "=", projectId), eb("project.main_project_id", "=", projectId)]),
				)
				.select("project_survey.survey_id")
				.distinct(),
		)
		.with("project_informants", (qb) =>
			qb
				.selectFrom("project_surveys")
				.innerJoin("survey_conducted", "survey_conducted.survey_id", "project_surveys.survey_id")
				.innerJoin(
					"informant_survey_conducted",
					"informant_survey_conducted.survey_conducted_id",
					"survey_conducted.id",
				)
				.innerJoin("informant", "informant.id", "informant_survey_conducted.informant_id")
				.select(["informant.id", "informant.age_group_id"])
				.distinct(),
		)
		.selectFrom("project_informants")
		.leftJoin("age_group", "age_group.id", "project_informants.age_group_id")
		.select(({ eb }) => [
			...bucketDefs.map(({ key, lower, upper }) =>
				eb.fn
					.coalesce(
						eb.fn.sum<string>(
							eb
								.case()
								.when(
									eb.and([
										eb("age_group.lower_limit", ">=", lower),
										eb("age_group.upper_limit", "<", upper),
									]),
								)
								.then(1)
								.else(0)
								.end(),
						),
						sql.lit(0),
					)
					.as(key),
			),
			eb.fn
				.coalesce(
					eb.fn.sum<string>(
						eb.case().when("project_informants.age_group_id", "is", null).then(1).else(0).end(),
					),
					sql.lit(0),
				)
				.as("unknown"),
		])
		.executeTakeFirst()) as Record<string, string | number | null | undefined> | undefined;

	const buckets: AgeBucketRecord = {};
	for (const { key } of bucketDefs) {
		buckets[key] = Number(row?.[key] ?? 0);
	}

	return {
		buckets,
		unknown: Number(row?.unknown ?? 0),
	};
}

export async function getAllStatData(projectId: number): Promise<StatData> {
	const [countsRow, genderRows, surveyConductedRows] = await Promise.all([
		db
			.with("project_ids", (qb) =>
				qb
					.selectFrom("project")
					.select("project.id")
					.where((eb) =>
						eb.or([
							eb("project.id", "=", projectId),
							eb("project.main_project_id", "=", projectId),
						]),
					),
			)
			.with("project_surveys", (qb) =>
				qb
					.selectFrom("project_ids")
					.innerJoin("project_survey", "project_survey.project_id", "project_ids.id")
					.select("project_survey.survey_id")
					.distinct(),
			)
			.with("project_tasks", (qb) =>
				qb
					.selectFrom("project_surveys")
					.innerJoin(
						"survey_contains_task",
						"survey_contains_task.survey_id",
						"project_surveys.survey_id",
					)
					.select("survey_contains_task.task_id")
					.distinct(),
			)
			.selectNoFrom(({ eb }) => [
				eb
					.selectFrom("project_surveys")
					.innerJoin("survey_conducted", "survey_conducted.survey_id", "project_surveys.survey_id")
					.innerJoin(
						"place_survey_conducted",
						"place_survey_conducted.survey_conducted_id",
						"survey_conducted.id",
					)
					.select(({ fn }) =>
						fn.count<string>("place_survey_conducted.place_id").distinct().as("total"),
					)
					.as("place"),
				eb
					.selectFrom("project_surveys")
					.innerJoin("survey_conducted", "survey_conducted.survey_id", "project_surveys.survey_id")
					.innerJoin(
						"informant_survey_conducted",
						"informant_survey_conducted.survey_conducted_id",
						"survey_conducted.id",
					)
					.select(({ fn }) =>
						fn.count<string>("informant_survey_conducted.informant_id").distinct().as("total"),
					)
					.as("inf"),
				eb
					.selectFrom("project_surveys")
					.select(({ fn }) => fn.countAll<string>().as("total"))
					.as("survey"),
				eb
					.selectFrom("phenomenon")
					.where((wb) =>
						wb.or([
							wb.exists(
								wb
									.selectFrom("phenomenon_tagset")
									.innerJoin(
										"project_tagset",
										"project_tagset.tagset_id",
										"phenomenon_tagset.tagset_id",
									)
									.innerJoin("project_ids", "project_ids.id", "project_tagset.project_id")
									.whereRef("phenomenon_tagset.phenomenon_id", "=", "phenomenon.id")
									.select(sql.lit(1).as("one")),
							),
							wb.exists(
								wb
									.selectFrom("phenomenon_task")
									.innerJoin("project_tasks", "project_tasks.task_id", "phenomenon_task.task_id")
									.whereRef("phenomenon_task.phenomenon_id", "=", "phenomenon.id")
									.select(sql.lit(1).as("one")),
							),
						]),
					)
					.select(({ fn }) => fn.countAll<string>().as("total"))
					.as("phen"),
				eb
					.selectFrom("response")
					.innerJoin("project_tasks", "project_tasks.task_id", "response.task_id")
					.select(({ fn }) => fn.countAll<string>().as("total"))
					.as("response"),
			])
			.executeTakeFirst(),
		db
			.with("project_surveys", (qb) =>
				qb
					.selectFrom("project")
					.innerJoin("project_survey", "project_survey.project_id", "project.id")
					.where((eb) =>
						eb.or([
							eb("project.id", "=", projectId),
							eb("project.main_project_id", "=", projectId),
						]),
					)
					.select("project_survey.survey_id")
					.distinct(),
			)
			.with("project_informants", (qb) =>
				qb
					.selectFrom("project_surveys")
					.innerJoin("survey_conducted", "survey_conducted.survey_id", "project_surveys.survey_id")
					.innerJoin(
						"informant_survey_conducted",
						"informant_survey_conducted.survey_conducted_id",
						"survey_conducted.id",
					)
					.innerJoin("informant", "informant.id", "informant_survey_conducted.informant_id")
					.select(["informant.id", "informant.gender"])
					.distinct(),
			)
			.selectFrom("project_informants")
			.where("project_informants.gender", "is not", null)
			.select(({ eb }) => [
				eb.ref("project_informants.gender").as("gender"),
				eb.fn.countAll<string>().as("total"),
			])
			.groupBy("project_informants.gender")
			.orderBy("project_informants.gender")
			.execute(),
		db
			.with("project_surveys", (qb) =>
				qb
					.selectFrom("project")
					.innerJoin("project_survey", "project_survey.project_id", "project.id")
					.where((eb) =>
						eb.or([
							eb("project.id", "=", projectId),
							eb("project.main_project_id", "=", projectId),
						]),
					)
					.select("project_survey.survey_id")
					.distinct(),
			)
			.selectFrom("project_surveys")
			.innerJoin("survey_conducted", "survey_conducted.survey_id", "project_surveys.survey_id")
			.leftJoin(
				"informant_survey_conducted",
				"informant_survey_conducted.survey_conducted_id",
				"survey_conducted.id",
			)
			.select(({ eb }) => [
				eb.ref("survey_conducted.id").as("round"),
				eb.fn.count<string>("informant_survey_conducted.informant_id").distinct().as("total"),
			])
			.groupBy("survey_conducted.id")
			.orderBy("survey_conducted.id")
			.execute(),
	]);

	return {
		gender: genderRows
			.filter((row): row is { gender: string; total: string } => row.gender !== null)
			.map((row) => ({
				gender: row.gender,
				total: Number(row.total),
			})),
		response: [{ total: Number(countsRow?.response ?? 0) }],
		place: [{ total: Number(countsRow?.place ?? 0) }],
		phen: [{ total: Number(countsRow?.phen ?? 0) }],
		inf: [{ total: Number(countsRow?.inf ?? 0) }],
		survey: [{ total: Number(countsRow?.survey ?? 0) }],
		survey_conducted: surveyConductedRows.map((row) => ({
			round: row.round,
			total: Number(row.total),
		})),
	};
}
