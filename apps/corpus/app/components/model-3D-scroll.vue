<script setup lang="ts">
import GUI from "lil-gui";
import * as THREE from "three";

const { $initLenis } = useNuxtApp();

const container = ref<HTMLDivElement | null>(null);

interface OrbStop {
	progress: number;
	x: number;
	y: number;
	z: number;
	scale: number;
}

const scrollStops: OrbStop[] = [
	{ progress: 0, x: 1.07, y: 0, z: 0, scale: 0.78 },
	{ progress: 0.35, x: -0.8, y: 0.2, z: 0, scale: 1.1 },
	{ progress: 0.7, x: 0.9, y: -0.3, z: 0, scale: 0.65 },
	{ progress: 1, x: 0, y: 0, z: 0, scale: 0.9 },
];

const targetPosition = new THREE.Vector3(1.07, 0, 0);
let targetScale = 0.78;

let gui: GUI;

const debugSettings = {
	positionX: 0,
	positionY: 0,
	positionZ: 0,

	rotationX: 0,
	rotationY: 0,
	rotationZ: 0,

	scale: 1,

	cameraX: 0,
	cameraY: 0,
	cameraZ: 4,

	animationIntensity: 0.12,
	scrollSensitivity: 0.0005,
};

let renderer: THREE.WebGLRenderer;
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
let orb: THREE.Mesh;
let lenis: ReturnType<typeof $initLenis>;

let animationId = 0;
let targetRotation = 0;

const vertexShader = `
    uniform float uTime;

    varying vec3 vNormal;
    varying vec3 vPosition;
    varying float vWave;

    void main() {
        vec3 pos = position;
        vec3 normal = normalize(normal);

        float wave1 = sin(pos.x * 3.0 + uTime * 1.2);
        float wave2 = sin(pos.y * 4.0 - uTime * 0.8);
        float wave3 = sin(pos.z * 3.5 + uTime);

        float wave = (wave1 + wave2 + wave3) / 3.0;

        float breathing = sin(uTime * 1.5) * 0.045;

        pos += normal * (wave * 0.075 + breathing);

        vWave = wave;
        vNormal = normalize(normalMatrix * normal);
        vPosition = pos;

        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
    }
`;

const fragmentShader = `
    uniform float uTime;

    varying vec3 vNormal;
    varying vec3 vPosition;
    varying float vWave;

    void main() {
        vec3 normal = normalize(vNormal);

        float fresnel = pow(
            1.0 - abs(dot(normal, vec3(0.0, 0.0, 1.0))),
            2.0
        );

        vec3 deepColor = vec3(0.12, 0.20, 0.55);
        vec3 brightColor = vec3(0.35, 0.75, 1.0);

        float gradient = smoothstep(-0.5, 0.8, vWave);

        vec3 color = mix(deepColor, brightColor, gradient);

        color += vec3(0.25, 0.45, 0.9) * fresnel * 0.8;

        float glow = 0.75 + sin(uTime * 1.5) * 0.08;

        gl_FragColor = vec4(color * glow, 0.95);
    }
`;

function initGUI() {
	gui = new GUI({
		title: "Orb Position",
	});

	const position = gui.addFolder("Position");

	position.add(debugSettings, "positionX", -5, 5, 0.01);
	position.add(debugSettings, "positionY", -5, 5, 0.01);
	position.add(debugSettings, "positionZ", -5, 5, 0.01);

	const rotation = gui.addFolder("Rotation");

	rotation.add(debugSettings, "rotationX", -Math.PI, Math.PI, 0.01);
	rotation.add(debugSettings, "rotationY", -Math.PI, Math.PI, 0.01);
	rotation.add(debugSettings, "rotationZ", -Math.PI, Math.PI, 0.01);

	const scale = gui.addFolder("Scale");

	scale.add(debugSettings, "scale", 0.1, 5, 0.01);

	const cameraFolder = gui.addFolder("Camera");

	cameraFolder.add(debugSettings, "cameraX", -10, 10, 0.1);
	cameraFolder.add(debugSettings, "cameraY", -10, 10, 0.1);
	cameraFolder.add(debugSettings, "cameraZ", 1, 15, 0.1);

	const animation = gui.addFolder("Animation");

	animation.add(debugSettings, "animationIntensity", 0, 1, 0.01);
	animation.add(debugSettings, "scrollSensitivity", 0, 0.002, 0.00001);

	gui
		.add(
			{
				copyValues: () => {
					const values = {
						position: orb.position.toArray(),
						rotation: orb.rotation.toArray(),
						scale: orb.scale.toArray(),
						camera: camera.position.toArray(),
					};

					navigator.clipboard.writeText(JSON.stringify(values, null, 2));
				},
			},
			"copyValues",
		)
		.name("Copy Values");
}

function handleScroll({ scroll, limit }: { scroll: number; limit: number }) {
	const progress = limit > 0 ? THREE.MathUtils.clamp(scroll / limit, 0, 1) : 0;

	const nextIndex = scrollStops.findIndex((stop, index) => stop.progress >= progress && index > 0);

	const index = nextIndex === -1 ? scrollStops.length - 1 : nextIndex;

	const previous = scrollStops[index - 1] ?? scrollStops[0];
	const next = scrollStops[index];

	const sectionProgress = THREE.MathUtils.clamp(
		(progress - previous.progress) / (next.progress - previous.progress),
		0,
		1,
	);

	targetPosition.set(
		THREE.MathUtils.lerp(previous.x, next.x, sectionProgress),
		THREE.MathUtils.lerp(previous.y, next.y, sectionProgress),
		THREE.MathUtils.lerp(previous.z, next.z, sectionProgress),
	);

	targetScale = THREE.MathUtils.lerp(previous.scale, next.scale, sectionProgress);
}

function resize() {
	if (!container.value) return;

	const width = container.value.clientWidth;
	const height = container.value.clientHeight;

	camera.aspect = width / height;
	camera.updateProjectionMatrix();

	renderer.setSize(width, height);
	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
}

function animate() {
	animationId = requestAnimationFrame(animate);

	const material = orb.material as THREE.ShaderMaterial;

	material.uniforms.uTime.value += 0.016;

	// Smooth scroll-driven position
	orb.position.lerp(targetPosition, 0.05);

	// Smooth scroll-driven scale
	const scale = THREE.MathUtils.lerp(orb.scale.x, targetScale, 0.05);

	orb.scale.setScalar(scale);

	// Gentle independent movement
	orb.rotation.x = Math.sin(material.uniforms.uTime.value * 0.3) * 0.12;

	renderer.render(scene, camera);
}

onMounted(() => {
	if (!container.value) return;

	// initGUI();

	scene = new THREE.Scene();

	camera = new THREE.PerspectiveCamera(
		35,
		container.value.clientWidth / container.value.clientHeight,
		0.1,
		100,
	);

	camera.position.z = 4;

	renderer = new THREE.WebGLRenderer({
		alpha: true,
		antialias: true,
	});

	renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
	renderer.setSize(container.value.clientWidth, container.value.clientHeight);

	renderer.setClearColor(0x000000, 0);

	container.value.appendChild(renderer.domElement);

	// Organic sphere geometry
	const geometry = new THREE.IcosahedronGeometry(1, 128);

	const material = new THREE.ShaderMaterial({
		uniforms: {
			uTime: { value: 0 },
		},
		vertexShader,
		fragmentShader,
		transparent: true,
		depthWrite: false,
	});

	orb = new THREE.Mesh(geometry, material);
	orb.position.set(1.07, 0, 0);
	orb.scale.setScalar(0.78);
	scene.add(orb);

	lenis = $initLenis();
	lenis.on("scroll", handleScroll);

	handleScroll({
		scroll: lenis.scroll,
		limit: lenis.limit,
	});

	window.addEventListener("resize", resize);

	animate();
});

onUnmounted(() => {
	gui?.destroy();
	cancelAnimationFrame(animationId);

	window.removeEventListener("resize", resize);

	lenis?.off("scroll", handleScroll);

	if (orb) {
		orb.geometry.dispose();
		(orb.material as THREE.Material).dispose();
	}

	renderer?.dispose();
	renderer?.domElement.remove();
});
</script>

<template>
	<div ref="container" class="fixed inset-0 z-0 pointer-events-none" />
</template>
