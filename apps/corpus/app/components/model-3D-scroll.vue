<script setup lang="ts">
import * as THREE from "three";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
/** Base */

// Canvas
const canvasRef = ref<HTMLCanvasElement | null>(null);

// Scene
const scene = new THREE.Scene();

/** Sizes */
const sizes = {
	width: window.innerWidth,
	height: window.innerHeight,
};

// Bubble Material
const material = new THREE.MeshPhysicalMaterial({
	metalness: 0,
	roughness: 0.05,
	transmission: 1,
	thickness: 1.5,
	ior: 1.33,
	transparent: true,
	clearcoat: 1,
	clearcoatRoughness: 0.05,
});

// Waveform Material
const waveformMaterial = new THREE.MeshPhysicalMaterial({
	color: 0xffffff,
	metalness: 0,
	roughness: 0.05,
	transmission: 0.85,
	thickness: 0.3,
	ior: 1.2,
	transparent: false,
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

	const direction = tail === "right" ? 1 : -1;
	const tailX = direction * width * 0.25;

	// Start at bottom left
	shape.moveTo(-rx, 0);

	// Left half and top of bubble
	shape.absellipse(0, 0, rx, ry, Math.PI, 0, true);

	// Right half down to tail
	shape.absellipse(0, 0, rx, ry, 0, Math.PI / 2, true);

	// Tail
	shape.lineTo(tailX + width * 0.06, -ry * 0.85);
	shape.lineTo(tailX, -ry - height * 0.3);
	shape.lineTo(tailX - width * 0.06, -ry * 0.85);

	// Close bottom
	shape.absellipse(0, 0, rx, ry, Math.PI / 2, Math.PI, true);

	const geometry = new THREE.ExtrudeGeometry(shape, {
		depth: 0.12,
		bevelEnabled: true,
		bevelSegments: 8,
		steps: 1,
		bevelSize: 0.04,
		bevelThickness: 0.04,
		curveSegments: 96,
	});

	geometry.center();

	const bubble = new THREE.Mesh(geometry, material);
	bubble.castShadow = true;
	bubble.receiveShadow = true;

	return bubble;
}

const waveformBars: {
	mesh: THREE.Mesh;
	phase: number;
	base: number;
}[] = [];

function addWaveform(bubble: THREE.Mesh, count = 15) {
	const barGeometry = new THREE.CapsuleGeometry(0.025, 0.12, 8, 16);

	for (let i = 0; i < count; i++) {
		const bar = new THREE.Mesh(barGeometry, waveformMaterial);

		const phase = i * 0.6;
		const base = 0.7 + Math.random() * 0.3;

		bar.position.set((i - (count - 1) / 2) * 0.11, 0, 0);

		bar.scale.y = base;

		bubble.add(bar);

		waveformBars.push({ mesh: bar, phase, base });
	}
}

onMounted(() => {
	if (!canvasRef.value) return;

	//Environment Map (360 degree image surrounding the camera)
	const rgbeLoader = new RGBELoader();
	rgbeLoader.load("/assets/env-maps/cloud_4k.hdr", (envMap) => {
		envMap.mapping = THREE.EquirectangularReflectionMapping;
		scene.environment = envMap;
		scene.background = null;
	});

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

	bubble1.position.set(-0.9, 0.8, 0);
	bubble2.position.set(1.0, -0.15, 0.2);
	bubble3.position.set(-1.0, -1.15, -0.1);

	bubble1.rotation.z = 0.08;
	bubble1.rotation.y = -0.12;

	bubble2.rotation.z = -0.08;
	bubble2.rotation.y = 0.12;

	bubble3.rotation.z = 0.04;
	bubble3.rotation.y = -0.08;

	scene.add(bubble1, bubble2, bubble3);

	addWaveform(bubble1, 17);
	addWaveform(bubble2, 13);
	addWaveform(bubble3, 15);

	/** Camera */
	// Base camera
	const camera = new THREE.PerspectiveCamera(75, sizes.width / sizes.height, 0.1, 100);
	camera.position.set(0, 0, 6);
	camera.lookAt(0, 0, 0);
	scene.add(camera);

	// // Controls
	// const controls = new OrbitControls(camera, canvasRef.value);
	// controls.enableDamping = true;

	/** Renderer */
	const renderer = new THREE.WebGLRenderer({
		canvas: canvasRef.value,
		antialias: true,
	});
	renderer.setSize(sizes.width, sizes.height);
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 1.2;

	/** Animate */
	const clock = new THREE.Clock();
	const tick = () => {
		const elapsedTime = clock.getElapsedTime();

		// Floating
		bubble1.position.y = 0.8 + Math.sin(elapsedTime) * 0.15;
		bubble2.position.y = -0.15 + Math.sin(elapsedTime + 2) * 0.15;
		bubble3.position.y = -1.15 + Math.sin(elapsedTime + 4) * 0.15;

		// Rotating
		bubble1.rotation.y += 0.001;
		bubble2.rotation.y += 0.0015;
		bubble3.rotation.y += 0.0008;

		// Waveform animation
		waveformBars.forEach(({ mesh, phase, base }) => {
			const wave =
				Math.sin(elapsedTime * 2.2 + phase) * 0.35 +
				Math.sin(elapsedTime * 3.5 + phase * 0.5) * 0.2;

			mesh.scale.y = Math.max(0.3, base + wave);
		});

		// Render
		renderer.render(scene, camera);

		// Call tick again on the next frame
		window.requestAnimationFrame(tick);
	};

	tick();

	window.addEventListener("resize", () => {
		// Update sizes
		sizes.width = window.innerWidth;
		sizes.height = window.innerHeight;

		// Update camera
		camera.aspect = sizes.width / sizes.height;
		camera.updateProjectionMatrix();

		// Update renderer
		renderer.setSize(sizes.width, sizes.height);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	});
});
</script>
<template>
	<canvas ref="canvasRef" class="fixed top-0 left-0 w-full h-full" />
</template>
