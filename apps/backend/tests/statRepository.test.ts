import {
	DummyDriver,
	Kysely,
	type LogEvent,
	PostgresAdapter,
	PostgresIntrospector,
	PostgresQueryCompiler,
} from "kysely";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { DB } from "@/types/db.ts";

const logQuery = vi.fn<(event: LogEvent) => void>();
const testDb = new Kysely<DB>({
	dialect: {
		createAdapter: () => new PostgresAdapter(),
		createDriver: () => new DummyDriver(),
		createIntrospector: (db) => new PostgresIntrospector(db),
		createQueryCompiler: () => new PostgresQueryCompiler(),
	},
	log: logQuery,
});

vi.mock("@/db/connect.ts", () => ({ db: testDb }));

const { getAgeBuckets, getAllStatData, getProjectById, getProjectTranscriptInstanceIds } =
	await import("@/db/statRepository.ts");

describe("Stat repository", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("looks up a project by id", async () => {
		await getProjectById(2);

		const query = logQuery.mock.calls[0]?.[0].query;
		expect(query?.sql).toBe(
			'select "id", "project_name", "main_project_id" from "project" where "id" = $1',
		);
		expect(query?.parameters).toEqual([2]);
	});

	it("queries distinct non-null transcript instance IDs scoped to the project hierarchy", async () => {
		const result = await getProjectTranscriptInstanceIds(2);
		expect(result).toEqual([]);

		const query = logQuery.mock.calls[0]?.[0].query;
		expect(query?.sql).toContain('select distinct "survey_conducted"."instance_id"');
		expect(query?.sql).toContain('("project"."id" = $1 or "project"."main_project_id" = $2)');
		expect(query?.sql).toContain('"survey_conducted"."instance_id" is not null');
		expect(query?.parameters).toEqual([2, 2]);
	});

	it("deduplicates informants, includes subprojects, and tracks unknown ages in getAgeBuckets", async () => {
		const result = await getAgeBuckets(2, [30, 50, 100]);

		expect(result).toEqual({
			buckets: {
				bucket_0_30: 0,
				bucket_30_50: 0,
				bucket_50_100: 0,
			},
			unknown: 0,
		});

		const query = logQuery.mock.calls[0]?.[0].query;
		expect(query?.sql).toContain('("project"."id" = $1 or "project"."main_project_id" = $2)');
		expect(query?.sql).toContain('select distinct "informant"."id", "informant"."age_group_id"');
		expect(query?.sql).toContain(
			'left join "age_group" on "age_group"."id" = "project_informants"."age_group_id"',
		);
		expect(query?.sql).toContain('as "bucket_0_30"');
		expect(query?.sql).toContain('as "bucket_30_50"');
		expect(query?.sql).toContain('as "bucket_50_100"');
		expect(query?.sql).toContain('"project_informants"."age_group_id" is null');
		expect(query?.sql).toContain('as "unknown"');
	});

	it("scopes all statistics to the project hierarchy without Cartesian joins", async () => {
		const result = await getAllStatData(2);

		expect(result).toEqual({
			gender: [],
			response: [{ total: 0 }],
			place: [{ total: 0 }],
			phen: [{ total: 0 }],
			inf: [{ total: 0 }],
			survey: [{ total: 0 }],
			survey_conducted: [],
		});

		expect(logQuery).toHaveBeenCalledTimes(3);
		const sqlQueries = logQuery.mock.calls.map(([event]) => event.query.sql);

		const countsSql = sqlQueries.find((q) => q.includes('"project_tasks"')) ?? "";
		expect(countsSql).toContain('("project"."id" = $1 or "project"."main_project_id" = $2)');
		expect(countsSql).toContain('count(distinct "place_survey_conducted"."place_id")');
		expect(countsSql).toContain('count(distinct "informant_survey_conducted"."informant_id")');
		expect(countsSql).toContain('from "phenomenon"');
		expect(countsSql).toContain('inner join "project_tagset"');
		expect(countsSql).toContain('from "phenomenon_task" inner join "project_tasks"');
		expect(countsSql).toContain(
			'from "response" inner join "project_tasks" on "project_tasks"."task_id" = "response"."task_id"',
		);

		const genderSql = sqlQueries.find((q) => q.includes('"project_informants"')) ?? "";
		expect(genderSql).toContain('select distinct "informant"."id", "informant"."gender"');
		expect(genderSql).toContain('where "project_informants"."gender" is not null');
		expect(genderSql).toContain('group by "project_informants"."gender"');

		const surveyConductedSql =
			sqlQueries.find((q) => q.includes('group by "survey_conducted"."id"')) ?? "";
		expect(surveyConductedSql).toContain('left join "informant_survey_conducted"');
		expect(surveyConductedSql).toContain(
			'count(distinct "informant_survey_conducted"."informant_id")',
		);
	});
});
