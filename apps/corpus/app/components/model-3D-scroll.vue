<script setup lang="ts">
import type Lenis from "lenis";
import * as THREE from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";

const props = defineProps<{
	environmentMap: string;
	isDark: boolean;
}>();
const emit = defineEmits<{ ready: [] }>();

const { $initLenis } = useNuxtApp();

let targetProgress = 0;
let currentProgress = 0;
let corporaTarget = 0;
let corporaProgress = 0;
let disposeScene: (() => void) | undefined;

const onLenisScroll = ({ scroll }: Lenis) => {
	const statistics = document.querySelector("#statistics");

	if (!statistics) return;

	const statisticsTop = statistics.getBoundingClientRect().top + scroll;

	const startScroll = 0;
	const endScroll = statisticsTop;

	const corpora = document.querySelector("#corpora");

	if (!corpora) return;

	const corporaTop = corpora.getBoundingClientRect().top + scroll;

	const corporaStart = corporaTop - window.innerHeight * 1.5;
	const corporaEnd = corporaTop - window.innerHeight * 0.3;

	corporaTarget = THREE.MathUtils.clamp(
		(scroll - corporaStart) / (corporaEnd - corporaStart),
		0,
		1,
	);

	targetProgress = THREE.MathUtils.clamp((scroll - startScroll) / (endScroll - startScroll), 0, 1);
};

// Canvas
const canvasRef = ref<HTMLCanvasElement | null>(null);

// Scene
const scene = new THREE.Scene();

/** Sizes */
const sizes = {
	width: window.innerWidth,
	height: window.innerHeight,
};

const offsetX = 4;

// Bubble Material

const material = new THREE.MeshPhysicalMaterial({
	color: new THREE.Color("#8470FF"),

	metalness: props.isDark ? 0.5 : 0.08,
	roughness: props.isDark ? 0.015 : 0.12,

	transmission: props.isDark ? 1 : 0.35,
	thickness: props.isDark ? 0.8 : 0.55,
	ior: 1.45,

	clearcoat: 1,
	clearcoatRoughness: 0.01,

	envMapIntensity: props.isDark ? 2 : 1.35,

	transparent: true,
	opacity: props.isDark ? 1 : 0.9,

	side: THREE.DoubleSide,
	depthWrite: false,
});

// Waveform Material
const waveformMaterial = new THREE.MeshBasicMaterial({
	transparent: true,
	opacity: 1,
	depthTest: false,
	depthWrite: false,
	toneMapped: false,
});

type BubbleOptions = {
	width: number;
	height: number;
	material: THREE.MeshPhysicalMaterial;
	tail: "left" | "right";
};

function createSpeechBubble({ width, height, material, tail }: BubbleOptions) {
	const shape = new THREE.Shape();

	const rx = width / 2;
	const ry = height / 2;

	const tailX = (tail === "right" ? 1 : -1) * width * 0.25;
	const tailHalfWidth = width * 0.06;
	const tailHeight = height * 0.3;

	const leftX = tailX - tailHalfWidth;
	const rightX = tailX + tailHalfWidth;

	// Exact ellipse attachment points
	const leftAngle = Math.atan2(-Math.sqrt(1 - (leftX / rx) ** 2), leftX / rx);

	const rightAngle = Math.atan2(-Math.sqrt(1 - (rightX / rx) ** 2), rightX / rx);

	const leftY = ry * Math.sin(leftAngle);
	const rightY = ry * Math.sin(rightAngle);

	// Start at the RIGHT tail attachment
	shape.moveTo(rightX, rightY);

	// Draw the entire ellipse, skipping only the tail opening.
	// IMPORTANT: Start and end angles must be in this order!
	shape.absellipse(0, 0, rx, ry, rightAngle, leftAngle + Math.PI * 2, false, 0);

	// Smoothly integrated pointed tail
	shape.bezierCurveTo(
		leftX - tailHalfWidth * 0.15,
		leftY - tailHeight * 0.15,
		tailX - tailHalfWidth * 0.3,
		-ry - tailHeight * 0.65,
		tailX,
		-ry - tailHeight,
	);

	shape.bezierCurveTo(
		tailX + tailHalfWidth * 0.3,
		-ry - tailHeight * 0.65,
		rightX + tailHalfWidth * 0.15,
		rightY - tailHeight * 0.15,
		rightX,
		rightY,
	);

	shape.closePath();

	const geometry = new THREE.ExtrudeGeometry(shape, {
		depth: 0.12,
		bevelEnabled: true,
		bevelSegments: 10,
		steps: 1,
		bevelSize: 0.025,
		bevelThickness: 0.035,
		curveSegments: 64,
	});

	geometry.center();

	const bubble = new THREE.Mesh(geometry, material);

	bubble.castShadow = true;
	bubble.receiveShadow = true;

	bubble.renderOrder = 2;
	return bubble;
}

const waveformBars: {
	mesh: THREE.Mesh;
	phase: number;
	base: number;
}[] = [];

function addWaveform(bubble: THREE.Mesh, count = 17) {
	const barGeometry = new THREE.CapsuleGeometry(
		0.02, // thickness
		0.3, // height
		8,
		16,
	);

	const spacing = 0.08;

	for (let i = 0; i < count; i++) {
		const bar = new THREE.Mesh(barGeometry, waveformMaterial);

		const phase = i * 0.45;

		// Symmetrical height distribution
		const center = (count - 1) / 2;
		const distance = Math.abs(i - center) / center;
		const base = 0.45 + (1 - distance) * 0.7;

		bar.position.set((i - center) * spacing, 0.12, 0.045);

		bar.scale.y = base;

		bar.renderOrder = 2;

		bubble.add(bar);

		waveformBars.push({
			mesh: bar,
			phase,
			base,
		});
	}
}

onMounted(() => {
	if (!canvasRef.value) return;

	let renderer: THREE.WebGLRenderer;
	try {
		renderer = new THREE.WebGLRenderer({
			canvas: canvasRef.value,
			antialias: true,
		});
	} catch {
		return;
	}

	const lenis = $initLenis();
	const unsubscribeScroll = lenis.on("scroll", onLenisScroll);

	// Bubbles
	const bubble1 = createSpeechBubble({
		width: 2.3,
		height: 1.45,
		material: material,
		tail: "right",
	});

	const bubble2 = createSpeechBubble({
		width: 1.65,
		height: 1.15,
		material: material,
		tail: "left",
	});

	const bubble3 = createSpeechBubble({
		width: 1.9,
		height: 1.25,
		material: material,
		tail: "left",
	});

	bubble1.position.set(-0.9 + offsetX, 1.3, 0);
	bubble2.position.set(1.7 + offsetX, -0.3, 0.2);
	bubble3.position.set(-1.0 + offsetX, -1.7, 0.6);

	// Scale bubbles
	bubble1.scale.setScalar(1.3);
	bubble2.scale.setScalar(1.3);
	bubble3.scale.setScalar(1.3);

	bubble1.rotation.z = 0.08;
	bubble1.rotation.y = -0.12;

	bubble2.rotation.z = -0.08;
	bubble2.rotation.y = 0.12;

	bubble3.rotation.z = 0.04;
	bubble3.rotation.y = -0.08;

	scene.add(bubble3, bubble2, bubble1);

	addWaveform(bubble1, 17);
	addWaveform(bubble2, 13);
	addWaveform(bubble3, 15);

	const bubble1Start = bubble1.position.clone();
	const bubble2Start = bubble2.position.clone();
	const bubble3Start = bubble3.position.clone();

	/** Camera */
	// Base camera
	const camera = new THREE.PerspectiveCamera(75, sizes.width / sizes.height, 0.1, 100);
	camera.position.set(0, 0, 6);
	camera.lookAt(0, 0, 0);
	scene.add(camera);

	renderer.setSize(sizes.width, sizes.height);
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 1.2;

	function animateBubbles(time: number, delta: number) {
		currentProgress = THREE.MathUtils.damp(currentProgress, targetProgress, 5, delta);

		const transition = THREE.MathUtils.clamp(currentProgress, 0, 1);

		const eased = THREE.MathUtils.smoothstep(transition, 0, 1);

		// Bubble 1 disappears
		bubble1.scale.setScalar(1.3 * (1 - eased));

		bubble1.position.x = THREE.MathUtils.lerp(bubble1Start.x, bubble1Start.x - 4, eased);

		bubble1.position.y = THREE.MathUtils.lerp(bubble1Start.y, bubble1Start.y + 3, eased);

		// Bubble 2 disappears
		bubble2.scale.setScalar(1.3 * (1 - eased));

		bubble2.position.x = THREE.MathUtils.lerp(bubble2Start.x, bubble2Start.x + 4, eased);

		// Bubble 3 moves to the center
		const basePosition = new THREE.Vector3().lerpVectors(
			bubble3Start,
			new THREE.Vector3(0, 0, 0),
			eased,
		);

		// Grow
		const scale = THREE.MathUtils.lerp(1.3, 2.5, eased);
		bubble3.scale.setScalar(scale);

		// Fade waveform during the spin
		waveformMaterial.opacity = 1 - THREE.MathUtils.smoothstep(corporaProgress, 0.35, 0.65);

		// Float after reaching the center
		const floatAmount = THREE.MathUtils.smoothstep(currentProgress, 0.65, 0.85);

		bubble3.position.x = basePosition.x;
		bubble3.position.y = basePosition.y + Math.sin(time * 1.5) * 0.12 * floatAmount;
		bubble3.position.z = basePosition.z;

		// Corpora animation
		corporaProgress = THREE.MathUtils.damp(corporaProgress, corporaTarget, 5, delta);
		const rotation = THREE.MathUtils.smoothstep(corporaProgress, 0, 1);

		bubble3.rotation.y = -0.08 + rotation * Math.PI;

		const movement = THREE.MathUtils.smoothstep(corporaProgress, 0.6, 1);
		const statsPosition = bubble3.position.clone();
		const statsScale = bubble3.scale.x;

		// Move relative to the existing center position
		bubble3.position.x = statsPosition.x + 3 * movement;
		bubble3.position.y = statsPosition.y + 2.5 * movement;

		// Scale relative to the existing statistics scale
		const finalScale = THREE.MathUtils.lerp(statsScale, 3, movement);
		bubble3.scale.setScalar(finalScale);
	}

	/** Animate */
	/** Animate */
	const timer = new THREE.Timer();
	timer.connect(document);

	let frame = 0;

	const tick = (timestamp: number) => {
		timer.update(timestamp);

		const elapsedTime = timer.getElapsed();
		const delta = timer.getDelta();

		// Bubble animation
		bubble1.rotation.y = -0.12 + Math.sin(elapsedTime * 1.2) * 0.14;
		bubble1.rotation.x = Math.cos(elapsedTime * 0.9) * 0.05;
		bubble1.rotation.z = 0.08 + Math.sin(elapsedTime * 0.8) * 0.04;

		bubble2.rotation.y = 0.12 + Math.sin(elapsedTime * 1.6 + Math.PI) * 0.18;
		bubble2.rotation.x = Math.sin(elapsedTime * 1.1 + 1.5) * 0.06;
		bubble2.rotation.z = -0.08 + Math.cos(elapsedTime * 1.3) * 0.05;

		bubble3.rotation.y = -0.08 + Math.sin(elapsedTime * 1.4 + 3) * 0.15;
		bubble3.rotation.x = Math.cos(elapsedTime * 1.2 + 2) * 0.05;
		bubble3.rotation.z = 0.04 + Math.sin(elapsedTime * 1.1 + 4) * 0.045;

		// Rotating
		bubble1.rotation.y += 0.001;
		bubble2.rotation.y += 0.0015;
		bubble3.rotation.y += 0.0008;

		animateBubbles(elapsedTime, delta);

		// Waveform animation
		waveformBars.forEach(({ mesh, phase, base }) => {
			const wave =
				Math.sin(elapsedTime * 2.2 + phase) * 0.35 +
				Math.sin(elapsedTime * 3.5 + phase * 0.5) * 0.2;

			mesh.scale.y = Math.max(0.3, base + wave);
		});

		renderer.render(scene, camera);

		frame = requestAnimationFrame(tick);
	};

	// Start animation
	frame = requestAnimationFrame(tick);

	const resize = () => {
		// Update sizes
		sizes.width = window.innerWidth;
		sizes.height = window.innerHeight;

		// Update camera
		camera.aspect = sizes.width / sizes.height;
		camera.updateProjectionMatrix();

		// Update renderer
		renderer.setSize(sizes.width, sizes.height);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
		onLenisScroll(lenis);
	};
	window.addEventListener("resize", resize);

	let disposed = false;
	const environment = new HDRLoader().load(
		props.environmentMap,
		(envMap) => {
			if (disposed) return;

			envMap.mapping = THREE.EquirectangularReflectionMapping;
			scene.environment = envMap;
			scene.environmentRotation.set(THREE.MathUtils.degToRad(90), 0, 0);

			onLenisScroll(lenis);
			currentProgress = targetProgress;
			corporaProgress = corporaTarget;
			frame = requestAnimationFrame(tick);
			emit("ready");
		},
		undefined,
		() => disposeScene?.(),
	);

	disposeScene = () => {
		disposed = true;
		disposeScene = undefined;
		cancelAnimationFrame(frame);
		timer.dispose();
		unsubscribeScroll();

		window.removeEventListener("resize", resize);
		const geometries = new Set<THREE.BufferGeometry>([
			bubble1.geometry,
			bubble2.geometry,
			bubble3.geometry,
		]);
		for (const { mesh } of waveformBars) geometries.add(mesh.geometry);
		for (const geometry of geometries) geometry.dispose();
		material.dispose();
		waveformMaterial.dispose();
		environment.dispose();
		renderer.dispose();
	};
});

onBeforeUnmount(() => {
	disposeScene?.();
});

watch(
	() => props.isDark,
	(isDark) => {
		scene.background = isDark ? null : new THREE.Color("#FFFFFF");

		// Bubble material
		material.opacity = isDark ? 1 : 0.9;
		material.metalness = isDark ? 0.5 : 0.08;
		material.roughness = isDark ? 0.015 : 0.12;
		material.transmission = isDark ? 1 : 0.35;
		material.thickness = isDark ? 0.8 : 0.55;
		material.envMapIntensity = isDark ? 2 : 1.35;
		material.needsUpdate = true;
	},
	{ immediate: true },
);
</script>
<template>
	<canvas ref="canvasRef" class="fixed top-0 left-0 w-full h-full" />
</template>
