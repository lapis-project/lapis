<script setup lang="ts">
import GUI from "lil-gui";
import * as THREE from "three";

const { $initLenis } = useNuxtApp();

const container = ref<HTMLDivElement | null>(null);

type TailSide = "left" | "right" | "top-right";

interface OrbStop {
	progress: number;
	x: number;
	y: number;
	z: number;
	scale: number;
}

const scrollStops: OrbStop[] = [
	{ progress: 0, x: 0, y: 0, z: 0, scale: 0.9 },
	{ progress: 0.35, x: -0.15, y: 0.1, z: 0, scale: 1.0 },
	{ progress: 0.7, x: 0.15, y: -0.1, z: 0, scale: 0.85 },
	{ progress: 1, x: 0, y: 0, z: 0, scale: 0.95 },
];

const targetPosition = new THREE.Vector3(1, 0, 0);
let targetScale = 0.76;

let orb: THREE.Group;

const waveformBars: {
	mesh: THREE.Mesh;
	phase: number;
	base: number;
}[] = [];

const floatingBubbles: THREE.Group[] = [];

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

interface BubbleStyle {
	flipX: boolean;
	flipY: boolean;
	radius: number;
	asymmetry: number;
	tailPosition: number;
	tailLength: number;
	rotation: number;
}

function randomBetween(min: number, max: number) {
	return min + Math.random() * (max - min);
}

function createBubbleStyle(): BubbleStyle {
	return {
		flipX: Math.random() > 0.5,
		flipY: Math.random() > 0.7,
		radius: randomBetween(0.35, 0.58),
		asymmetry: randomBetween(0.08, 0.25),
		tailPosition: randomBetween(-0.3, 0.35),
		tailLength: randomBetween(0.18, 0.38),
		rotation: randomBetween(-0.06, 0.06),
	};
}

let renderer: THREE.WebGLRenderer;
let scene: THREE.Scene;
let camera: THREE.PerspectiveCamera;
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

	const time = performance.now() * 0.001;

	// Smooth scroll-driven positioning
	orb.position.lerp(targetPosition, 0.05);

	// Smooth scroll-driven scaling
	const scale = THREE.MathUtils.lerp(orb.scale.x, targetScale, 0.05);

	orb.scale.setScalar(scale);

	// Gentle floating movement of the entire composition
	orb.rotation.x = Math.sin(time * 0.35) * 0.035;
	orb.rotation.y = Math.cos(time * 0.25) * 0.035;

	// Individual bubble floating
	floatingBubbles.forEach((bubble, index) => {
		const phase = index * 1.8;

		bubble.position.y += Math.sin(time * 0.7 + phase) * 0.0008;

		bubble.rotation.z = Math.sin(time * 0.45 + phase) * 0.012;
	});

	// Continuously animate the audio waveform
	waveformBars.forEach(({ mesh, phase, base }) => {
		const wave = Math.sin(time * 2.2 + phase) * 0.35 + Math.sin(time * 3.5 + phase * 0.5) * 0.2;

		const height = base + wave;

		mesh.scale.y = Math.max(0.25, height);

		// Slight horizontal movement for a more organic feel
		mesh.position.x += Math.sin(time + phase) * 0.0002;
	});

	renderer.render(scene, camera);
}

function createSpeechBubble(
	parent: THREE.Group,
	x: number,
	y: number,
	width: number,
	height: number,
	color: string,
	waveColor: string,
	hasWaveform = true,
	tailSide: TailSide,
) {
	const style = createBubbleStyle();

	const bubble = new THREE.Group();
	const bodyGroup = new THREE.Group();
	const tailGroup = new THREE.Group();

	bubble.add(bodyGroup);
	bubble.add(tailGroup);

	const bubbleMaterial = new THREE.MeshBasicMaterial({
		color,
		side: THREE.DoubleSide,
	});

	const shape = createOrganicShape(width, height, style);

	const body = new THREE.Mesh(new THREE.ShapeGeometry(shape, 64), bubbleMaterial);

	bodyGroup.add(body);

	const tail = new THREE.Mesh(
		new THREE.ShapeGeometry(createOrganicTail(width, height, tailSide), 32),
		bubbleMaterial,
	);

	tail.position.z = -0.001;
	tailGroup.add(tail);
	tailGroup.position.set(0, 0, 0);

	bodyGroup.scale.x = style.flipX ? -1 : 1;
	bodyGroup.scale.y = style.flipY ? -1 : 1;

	bodyGroup.rotation.z = style.rotation;

	// Animated audio waveform
	if (hasWaveform) {
		const barCount = 23;

		for (let i = 0; i < barCount; i++) {
			const t = i / (barCount - 1);

			const base = 0.45 + Math.sin(t * Math.PI) * 0.9;

			const geometry = new THREE.CapsuleGeometry(0.012, 0.12, 4, 8);

			const material = new THREE.MeshBasicMaterial({
				color: waveColor,
			});

			const bar = new THREE.Mesh(geometry, material);

			bar.position.set((t - 0.5) * width * 0.65, -height * 0.02, 0.03);

			bar.scale.y = base;

			bodyGroup.add(bar);

			waveformBars.push({
				mesh: bar,
				phase: i * 0.55,
				base,
			});
		}
	}

	bubble.position.set(x, y, 0);

	parent.add(bubble);
	floatingBubbles.push(bubble);

	return bubble;
}

function createOrganicShape(width: number, height: number, style: BubbleStyle) {
	const shape = new THREE.Shape();

	const segments = 96;
	const points: THREE.Vector2[] = [];

	const phase = Math.random() * Math.PI * 2;

	// Low-frequency variations create smooth organic silhouettes
	const waves = [
		{
			frequency: 2,
			amplitude: style.asymmetry * 0.35,
			phase: phase,
		},
		{
			frequency: 3,
			amplitude: style.asymmetry * 0.18,
			phase: phase * 1.7,
		},
		{
			frequency: 4,
			amplitude: style.asymmetry * 0.08,
			phase: phase * 0.6,
		},
	];

	for (let i = 0; i < segments; i++) {
		const angle = (i / segments) * Math.PI * 2;

		let distortion = 1;

		for (const wave of waves) {
			distortion += Math.sin(angle * wave.frequency + wave.phase) * wave.amplitude;
		}

		const radiusX = width * 0.5 * distortion;
		const radiusY = height * 0.5 * distortion;

		points.push(new THREE.Vector2(Math.cos(angle) * radiusX, Math.sin(angle) * radiusY));
	}

	// Smooth closed Catmull-Rom curve
	const curve = new THREE.SplineCurve(points);

	const smoothPoints = curve.getPoints(segments * 3);

	shape.setFromPoints(smoothPoints);
	shape.closePath();

	return shape;
}

// Decorative quotation marks
function createQuoteMark(parent: THREE.Group, x: number, y: number) {
	const material = new THREE.MeshBasicMaterial({
		color: "#245e50",
	});

	for (let i = 0; i < 2; i++) {
		const shape = new THREE.Shape();

		shape.moveTo(0, 0.055);
		shape.bezierCurveTo(-0.025, 0.11, -0.09, 0.1, -0.09, 0.045);

		shape.bezierCurveTo(-0.09, -0.01, -0.035, -0.025, -0.015, 0.015);

		shape.lineTo(0, 0.055);
		shape.closePath();

		const mark = new THREE.Mesh(new THREE.ShapeGeometry(shape, 16), material);

		mark.position.set(x + i * 0.13, y, 0.04);
		parent.add(mark);
	}
}

function createOrganicTail(width: number, height: number, side: TailSide) {
	const shape = new THREE.Shape();

	if (side === "top-right") {
		shape.moveTo(width * 0.3, height * 0.36);
		shape.lineTo(width * 0.48, height * 0.72);
		shape.lineTo(width * 0.42, height * 0.3);
	} else {
		const direction = side === "left" ? -1 : 1;

		shape.moveTo(direction * width * 0.3, -height * 0.36);
		shape.lineTo(direction * width * 0.48, -height * 0.72);
		shape.lineTo(direction * width * 0.42, -height * 0.3);
	}

	shape.closePath();
	return shape;
}

function createSpeechBubbles() {
	createSpeechBubble(orb, -0.38, 0.66, 1.55, 0.82, "#c9afe9", "#ffffff", true, "left");

	const quoteBubble = createSpeechBubble(
		orb,
		0.68,
		-0.12,
		1.12,
		0.68,
		"#f0f5ed",
		"#245e50",

		true,
		"top-right",
	);

	createSpeechBubble(orb, -0.58, -0.85, 1.45, 0.78, "#dcebe0", "#376f62", true, "right");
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

	// Create speech bubble composition
	orb = new THREE.Group();

	orb.position.set(0.6, 0, 0);
	orb.scale.setScalar(0.2);

	scene.add(orb);

	createSpeechBubbles();

	// lenis = $initLenis();
	// lenis.on("scroll", handleScroll);

	// handleScroll({
	// 	scroll: lenis.scroll,
	// 	limit: lenis.limit,
	// });

	window.addEventListener("resize", resize);

	animate();
});

onUnmounted(() => {
	gui?.destroy();
	cancelAnimationFrame(animationId);

	window.removeEventListener("resize", resize);

	lenis?.off("scroll", handleScroll);

	if (orb) {
		orb.traverse((child) => {
			if (child instanceof THREE.Mesh) {
				child.geometry.dispose();

				if (Array.isArray(child.material)) {
					child.material.forEach((material) => material.dispose());
				} else {
					child.material.dispose();
				}
			}
		});
	}

	renderer?.dispose();
	renderer?.domElement.remove();
});
</script>

<template>
	<div ref="container" class="fixed inset-0 z-0 pointer-events-none" />
</template>
