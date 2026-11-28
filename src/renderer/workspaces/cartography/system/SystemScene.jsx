import { useRef, useMemo, useCallback, useState, useEffect } from "react";
import { Canvas, useThree, useFrame, extend } from "@react-three/fiber";
import { OrbitControls as ThreeOrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { orbitalPosition, orbitEuler, ellipsePoints } from "./utils";

/* The system view always renders as a dark "outer space" scene,
   regardless of the active UI theme. */
const SPACE_BG = "#0a0a14";

/* ── Custom OrbitControls (replaces @react-three/drei) ──── */
const orbitControlsRef = { current: null };

// Recursively find an orbital's world-space position (handles moons/sub-orbitals)
const findOrbitalWorldPos = (orbitals, targetId, parentPos = new THREE.Vector3()) => {
    for (const orb of orbitals) {
        const flat = orbitalPosition(orb);
        const euler = orbitEuler(orb);
        const v = new THREE.Vector3(flat[0], flat[1], flat[2]);
        v.applyEuler(new THREE.Euler(euler[0], euler[1], euler[2], 'XYZ'));
        const worldPos = parentPos.clone().add(v);
        if (orb.id === targetId) return worldPos;
        if (orb.orbitals?.length) {
            const found = findOrbitalWorldPos(orb.orbitals, targetId, worldPos);
            if (found) return found;
        }
    }
    return null;
};

const OrbitControls = ({ enableDamping, dampingFactor, minDistance, maxDistance, zoomToSelected, selectedId, systemData }) => {
    const { camera, gl } = useThree();
    const controlsRef = useRef();
    const animating = useRef(false);
    const prevSelectedId = useRef(null);
    const targetPos = useRef(new THREE.Vector3());
    const targetLook = useRef(new THREE.Vector3());
    const systemDataRef = useRef(systemData);
    const zoomToSelectedRef = useRef(zoomToSelected);
    const selectedIdRef = useRef(selectedId);
    // Tracks the last known world position of the selected orbital to detect date-driven movement
    const lastKnownOrbitalPos = useRef(new THREE.Vector3());

    // Keep refs in sync so useFrame always has latest values without re-renders
    systemDataRef.current = systemData;
    zoomToSelectedRef.current = zoomToSelected;
    selectedIdRef.current = selectedId;

    useEffect(() => {
        const controls = new ThreeOrbitControls(camera, gl.domElement);
        if (enableDamping !== undefined) controls.enableDamping = enableDamping;
        if (dampingFactor !== undefined) controls.dampingFactor = dampingFactor;
        if (minDistance !== undefined) controls.minDistance = minDistance;
        if (maxDistance !== undefined) controls.maxDistance = maxDistance;
        controlsRef.current = controls;
        orbitControlsRef.current = controls;
        return () => { controls.dispose(); orbitControlsRef.current = null; };
    }, [camera, gl, enableDamping, dampingFactor, minDistance, maxDistance]);

    /* Kick off zoom animation when selection changes */
    useEffect(() => {
        if (!zoomToSelected || !selectedId || selectedId === prevSelectedId.current) {
            prevSelectedId.current = selectedId;
            return;
        }
        prevSelectedId.current = selectedId;
        lastKnownOrbitalPos.current.set(Infinity, Infinity, Infinity); // force re-zoom on new selection
        animating.current = true;
    }, [selectedId, zoomToSelected]);

    useFrame(() => {
        const controls = controlsRef.current;
        if (!controls) return;

        const curZoom = zoomToSelectedRef.current;
        const curId = selectedIdRef.current;
        const curData = systemDataRef.current;

        // When zoom-to-selected is on, check if the orbital has moved (date changed)
        // and re-trigger zoom only if so — otherwise leave the camera free
        if (curZoom && curId) {
            const curPos = curId === "center"
                ? new THREE.Vector3(0, 0, 0)
                : findOrbitalWorldPos(curData?.orbitals ?? [], curId) ?? null;

            if (curPos && curPos.distanceTo(lastKnownOrbitalPos.current) > 0.01) {
                // Orbital moved — update target and kick off zoom
                lastKnownOrbitalPos.current.copy(curPos);
                targetLook.current.copy(curPos);
                const dir = new THREE.Vector3().subVectors(camera.position, curPos).normalize();
                if (dir.lengthSq() < 0.0001) dir.set(0, 1, 1).normalize();
                const objSize = curId === "center" ? (curData?.center?.size ?? 3) : 0.8;
                const dist = Math.max(objSize * 5, 8);
                targetPos.current.copy(curPos).addScaledVector(dir, dist);
                animating.current = true;
            }
        }

        if (animating.current) {
            const lerpFactor = 0.12;
            camera.position.lerp(targetPos.current, lerpFactor);
            controls.target.lerp(targetLook.current, lerpFactor);

            if (camera.position.distanceTo(targetPos.current) < 0.05 &&
                controls.target.distanceTo(targetLook.current) < 0.05) {
                controls.target.copy(targetLook.current);
                animating.current = false;
                // Camera is now settled — user has full free control until orbital moves again
            }
        }

        controls.update();
    });

    return null;
};

/* ── Bloom post-processing (sun glow) ────────────────────── */
const BloomEffect = ({ threshold = 1.0, strength = 1.5, radius = 0.8 }) => {
    const { gl, scene, camera, size } = useThree();
    const composerRef = useRef();

    useEffect(() => {
        const composer = new EffectComposer(gl);
        composer.addPass(new RenderPass(scene, camera));

        const bloom = new UnrealBloomPass(
            new THREE.Vector2(size.width, size.height),
            strength,
            radius,
            threshold,
        );
        composer.addPass(bloom);
        composerRef.current = composer;

        return () => composer.dispose();
    }, [gl, scene, camera, threshold, strength, radius]);

    useEffect(() => {
        composerRef.current?.setSize(size.width, size.height);
    }, [size]);

    useFrame(() => {
        composerRef.current?.render();
    }, 1);

    return null;
};

const api = window.api;
const gltfLoader = new GLTFLoader();



/* ── Orbit ring (dashed circle line) ─────────────────────── */

const OrbitRing = ({ radius, eccentricity = 0, color = "#aaaacc", visible = true, dashed = false }) => {
    if (!visible) return null;
    const segments = 128;

    const { lineObj, geo, mat } = useMemo(() => {
        const pts = ellipsePoints(radius, eccentricity, segments).map(
            ([x, y, z]) => new THREE.Vector3(x, y, z)
        );
        const geo = new THREE.BufferGeometry().setFromPoints(pts);
        const mat = dashed
            ? new THREE.LineDashedMaterial({
                color,
                transparent: true,
                opacity: 0.35,
                dashSize: radius * 0.06,
                gapSize: radius * 0.04,
            })
            : new THREE.LineBasicMaterial({
                color,
                transparent: true,
                opacity: 0.35,
            });
        const l = new THREE.Line(geo, mat);
        if (dashed) l.computeLineDistances();
        return { lineObj: l, geo, mat };
    }, [radius, eccentricity, color, dashed, segments]);

    useEffect(() => {
        return () => { geo.dispose(); mat.dispose(); };
    }, [geo, mat]);

    return <primitive object={lineObj} />;
};




/* ── Sphere body (center or orbital) ─────────────────────── */

const SphereBody = ({ size, color, emissive, emissiveIntensity = 0, textureFilePath }) => {
    const [texture, setTexture] = useState(null);

    useEffect(() => {
        if (!textureFilePath) {
            setTexture((prev) => { prev?.dispose(); return null; });
            return;
        }
        let cancelled = false;
        let blobUrl = null;
        (async () => {
            try {
                const res = await api.files?.read(textureFilePath);
                
                if (cancelled) return;
                if (!res?.ok) {
                    return;
                }
                const u8 = res.bytes instanceof Uint8Array ? res.bytes : new Uint8Array(res.bytes);
                const blob = new Blob([u8], { type: res.mime || 'image/png' });
                blobUrl = URL.createObjectURL(blob);
                const tex = await new THREE.TextureLoader().loadAsync(blobUrl);
                URL.revokeObjectURL(blobUrl);
                blobUrl = null;
                if (cancelled) { tex.dispose(); return; }
                tex.colorSpace = THREE.SRGBColorSpace;
                tex.wrapS = THREE.RepeatWrapping;
                tex.wrapT = THREE.ClampToEdgeWrapping;
                tex.needsUpdate = true;
                setTexture((prev) => { prev?.dispose(); return tex; });
            } catch (err) {
                if (blobUrl) URL.revokeObjectURL(blobUrl);
                if (!cancelled) console.error("[SphereBody] texture load error:", textureFilePath, err);
            }
        })();
        return () => { cancelled = true; if (blobUrl) URL.revokeObjectURL(blobUrl); };
    }, [textureFilePath]);

    // Cleanup on unmount
    useEffect(() => {
        return () => { setTexture((prev) => { prev?.dispose(); return null; }); };
    }, []);


    return (
        <mesh>
            <sphereGeometry args={[size, 64, 64]} />
            <meshStandardMaterial
                key={texture ? `tex-${texture.id}` : 'no-tex'}
                color={texture ? '#ffffff' : color}
                map={texture || undefined}
                emissive={texture ? '#000000' : (emissive || color)}
                emissiveIntensity={texture ? 0 : emissiveIntensity}
            />
        </mesh>
    );
};



/* ── GLTF model body (non-suspending) ───────────────────── */

const ModelBody = ({ relFilePath, size }) => {
    const [scene, setScene] = useState(null);
    const baseRadiusRef = useRef(1);

    useEffect(() => {
        if (!relFilePath) { setScene((prev) => { disposeScene(prev); return null; }); return; }
        let cancelled = false;

        (async () => {
            const res = await api.files?.read(relFilePath);
            if (cancelled || !res?.ok) return;
            const u8 = res.bytes instanceof Uint8Array ? res.bytes : new Uint8Array(res.bytes);
            gltfLoader.parse(u8.buffer, "", (gltf) => {
                if (cancelled) return;
                const clone = gltf.scene.clone(true);
                const box = new THREE.Box3().setFromObject(clone);
                const sphere = new THREE.Sphere();
                box.getBoundingSphere(sphere);
                baseRadiusRef.current = sphere.radius > 0 ? sphere.radius : 1;
                setScene((prev) => { disposeScene(prev); return clone; });
            }, (err) => {
                if (!cancelled) console.warn("GLB parse error:", err);
            });
        })();

        return () => { cancelled = true; };
    }, [relFilePath]);

    useEffect(() => {
        if (!scene) return;
        const scale = size / baseRadiusRef.current;
        scene.scale.setScalar(scale);
    }, [scene, size]);

    useEffect(() => {
        return () => { setScene((prev) => { disposeScene(prev); return null; }); };
    }, []);

    if (!scene) return null;
    return <primitive object={scene} />;
};

function disposeScene(obj) {
    if (!obj) return;
    obj.traverse?.((child) => {
        child.geometry?.dispose();
        if (child.material) {
            const materials = Array.isArray(child.material) ? child.material : [child.material];
            materials.forEach((m) => {
                m.map?.dispose(); m.normalMap?.dispose(); m.roughnessMap?.dispose();
                m.dispose();
            });
        }
    });
}




/* ── Billboard label (canvas-texture sprite) ─────────────── */

const BillboardLabel = ({ text, yOffset = 2, color = '#cccccc', fontSize = 48 }) => {
    const prevTexRef = useRef(null);
    const spriteRef = useRef();

    const texture = useMemo(() => {
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        ctx.font = `${fontSize/2}px Rajdhani`;
        const metrics = ctx.measureText(text);
        const w = metrics.width + 20;
        const h = fontSize * 1.5;
        canvas.width = w;
        canvas.height = h;
        ctx.font = `${fontSize/2}px Rajdhani`;
        ctx.fillStyle = color;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, w / 2, h / 2);
        const tex = new THREE.CanvasTexture(canvas);
        tex.needsUpdate = true;
        return tex;
    }, [text, color, fontSize]);

    // Dispose previous texture when it changes
    useEffect(() => {
        if (prevTexRef.current && prevTexRef.current !== texture) {
            prevTexRef.current.dispose();
        }
        prevTexRef.current = texture;
    }, [texture]);

    // Dispose on unmount
    useEffect(() => {
        return () => { prevTexRef.current?.dispose(); };
    }, []);

    const aspect = useMemo(() => texture.image.width / texture.image.height, [texture]);

    // Scale the label inversely with camera distance so it stays readable
    // when zoomed out and doesn't become oversized when zoomed in.
    useFrame(({ camera }) => {
        const sprite = spriteRef.current;
        if (!sprite) return;
        // Get world position of the sprite's parent (the orbital group)
        const worldPos = new THREE.Vector3();
        sprite.getWorldPosition(worldPos);
        const dist = camera.position.distanceTo(worldPos);
        // Base height scales with sqrt of distance for a balanced feel
        const baseH = 1.2;
        const h = baseH * Math.sqrt(dist) * 0.18;
        // Clamp so labels don't vanish or become absurdly large
        const clamped = Math.max(0.3, Math.min(h, 6));
        sprite.scale.set(clamped * aspect, clamped, 1);
    });

    return (
        <sprite ref={spriteRef} position={[0, yOffset, 0]}>
            <spriteMaterial map={texture} transparent depthTest={false} />
        </sprite>
    );
};



/* ── Saturn-like ring around a body ──────────────────────── */

const PlanetRing = ({ size, innerRadius = 1.4, outerRadius = 2.2, color = "#aa8866", tilt = 15 }) => {
    const tiltRad = (tilt * Math.PI) / 180;
    return (
        <mesh rotation={[tiltRad, 0, 0]}>
            <ringGeometry args={[size * innerRadius, size * outerRadius, 64]} />
            <meshStandardMaterial color={color} side={THREE.DoubleSide} transparent opacity={0.7} />
        </mesh>
    );
};



/* ── Atmosphere shell (transparent outer sphere) ─────────── */

const AtmosphereShell = ({ size, color = "#88ccff", opacity = 0.15 }) => (
    <mesh>
        <sphereGeometry args={[size * 1.15, 32, 32]} />
        <meshStandardMaterial color={color} transparent opacity={opacity} side={THREE.BackSide} depthWrite={false} />
    </mesh>
);




/* ── Generic scene object (picks sphere vs model) ───────── */

const SceneObject = ({
    renderFormat,
    color,
    size,
    modelFilePath,
    textureFilePath,
    emissiveIntensity,
    position = [0, 0, 0],
    selected,
    onClick,
    onPointerOver,
    onPointerOut,
    label,
    showLabel,
    hasRing,
    ringColor,
    ringInnerRadius,
    ringOuterRadius,
    ringTilt,
    hasAtmosphere,
    atmosphereColor,
    atmosphereOpacity,
}) => {
    const groupRef = useRef();
    const markerRadius = Math.max(size * 0.09, 0.03);
    const markerHeight = Math.max(size * 0.275, 0.09);
    const markerGap = Math.max(size * 0.12, 0.05);
    const objectTop = size * (hasAtmosphere ? 1.15 : 1.0);
    const markerY = objectTop + markerGap + markerHeight * 0.5;


    return (
        <group ref={groupRef} position={position}>
            {/* selection indicator cone */}
            {selected && (
                <mesh position={[0, markerY, 0]} rotation={[Math.PI, 0, 0]}>
                    <coneGeometry args={[markerRadius, markerHeight, 24]} />
                    <meshBasicMaterial color="#22c55e" transparent opacity={0.95} />
                </mesh>
            )}

            {/* hit target – invisible sphere slightly larger for easier clicking */}
            <mesh
                visible={false}
                onClick={onClick}
                onPointerOver={onPointerOver}
                onPointerOut={onPointerOut}
            >
                <sphereGeometry args={[size * 1.4, 16, 16]} />
                <meshBasicMaterial />
            </mesh>

            {renderFormat === "model" && modelFilePath ? (
                <ModelBody relFilePath={modelFilePath} size={size} />
            ) : (
                <SphereBody
                    size={size}
                    color={color}
                    emissiveIntensity={emissiveIntensity ?? 0}
                    textureFilePath={textureFilePath}
                />
            )}

            {hasRing && (
                <PlanetRing size={size} innerRadius={ringInnerRadius} outerRadius={ringOuterRadius} color={ringColor} tilt={ringTilt} />
            )}

            {hasAtmosphere && (
                <AtmosphereShell size={size} color={atmosphereColor} opacity={atmosphereOpacity} />
            )}

            {showLabel && label && (
                <BillboardLabel text={label} yOffset={size * 1.8} />
            )}
        </group>
    );
};




/* ── Scene contents ──────────────────────────────────────── */

/* Recursive orbital renderer (handles sub-orbitals) */
const OrbitalGroup = ({ orbital, showOrbitPaths, showLabels, selectedId, onSelect, handlePointerStyle }) => {
    const pos = orbitalPosition(orbital);
    const rot = orbitEuler(orbital);
    const showPath = showOrbitPaths && orbital.showOrbitPath !== false;

    return (
        <group rotation={rot}>
            {showPath && (
                <OrbitRing
                    radius={orbital.orbitRadius}
                    eccentricity={orbital.eccentricity}
                    color={orbital.color}
                    dashed={orbital.dashedOrbit === true}
                />
            )}
            <group position={pos}>
                <SceneObject
                    renderFormat={orbital.renderFormat}
                    color={orbital.color}
                    size={orbital.size ?? 0.8}
                    modelFilePath={orbital.modelFilePath}
                    textureFilePath={orbital.textureFilePath}
                    emissiveIntensity={0}
                    selected={selectedId === orbital.id}
                    onClick={(e) => { e.stopPropagation(); onSelect(orbital.id); }}
                    onPointerOver={handlePointerStyle("pointer")}
                    onPointerOut={handlePointerStyle("default")}
                    label={orbital.label}
                    showLabel={showLabels && orbital.showLabel !== false}
                    hasRing={orbital.hasRing}
                    ringColor={orbital.ringColor}
                    ringInnerRadius={orbital.ringInnerRadius}
                    ringOuterRadius={orbital.ringOuterRadius}
                    ringTilt={orbital.ringTilt}
                    hasAtmosphere={orbital.hasAtmosphere}
                    atmosphereColor={orbital.atmosphereColor}
                    atmosphereOpacity={orbital.atmosphereOpacity}
                />
                {(orbital.orbitals ?? []).map((subOrb) => (
                    <OrbitalGroup
                        key={subOrb.id}
                        orbital={subOrb}
                        showOrbitPaths={showOrbitPaths}
                        showLabels={showLabels}
                        selectedId={selectedId}
                        onSelect={onSelect}
                        handlePointerStyle={handlePointerStyle}
                    />
                ))}
            </group>
        </group>
    );
};

const SceneContents = ({
    systemData,
    selectedId,
    onSelect,
    showOrbitPaths,
    showLabels,
}) => {
    const { center, orbitals = [], lighting = {} } = systemData;

    const ambientIntensity = lighting.ambientIntensity ?? 0.3;
    const pointIntensity = lighting.pointIntensity ?? 5;
    const pointDistance = lighting.pointDistance ?? 1500;
    const pointDecay = lighting.pointDecay ?? 0.1;

    const handlePointerStyle = useCallback((cursor) => (e) => {
        e.stopPropagation();
        document.body.style.cursor = cursor;
    }, []);

    /* Normalise emissive intensity so all star colours produce a
       consistent bloom brightness (ITU BT.709 luminance). */
    const centerEmissive = useMemo(() => {
        if (!center || center.renderFormat !== "sphere") return 0;
        const c = new THREE.Color(center.color);
        const lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
        const targetLum = 1.0;
        return Math.min(targetLum / Math.max(lum, 0.1), 5);
    }, [center?.color, center?.renderFormat]);

    return (
        <>
            {/* Lights */}
            <ambientLight intensity={ambientIntensity} />
            <pointLight position={[0, 0, 0]} intensity={pointIntensity} distance={pointDistance} decay={pointDecay} />

            {/* Center object */}
            {center && (
                <SceneObject
                    renderFormat={center.renderFormat}
                    color={center.color}
                    size={center.size ?? 3}
                    modelFilePath={center.modelFilePath}
                    textureFilePath={center.textureFilePath}
                    emissiveIntensity={centerEmissive}
                    selected={selectedId === "center"}
                    onClick={(e) => { e.stopPropagation(); onSelect("center"); }}
                    onPointerOver={handlePointerStyle("pointer")}
                    onPointerOut={handlePointerStyle("default")}
                    label={center.label}
                    showLabel={showLabels}
                    hasAtmosphere={center.hasAtmosphere}
                    atmosphereColor={center.atmosphereColor}
                    atmosphereOpacity={center.atmosphereOpacity}
                />
            )}

            {/* Orbitals (recursive) */}
            {orbitals.map((orb) => (
                <OrbitalGroup
                    key={orb.id}
                    orbital={orb}
                    showOrbitPaths={showOrbitPaths}
                    showLabels={showLabels}
                    selectedId={selectedId}
                    onSelect={onSelect}
                    handlePointerStyle={handlePointerStyle}
                />
            ))}

            {/* Stars backdrop – simple point field */}
            <StarField />
        </>
    );
};




/* ── Distant star backdrop ───────────────────────────────── */

const StarField = ({ count = 1500, radius = 400 }) => {
    const positions = useMemo(() => {
        const arr = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            const r = radius + Math.random() * radius * 0.5;
            arr[i * 3] = r * Math.sin(phi) * Math.cos(theta);
            arr[i * 3 + 1] = r * Math.sin(phi) * Math.sin(theta);
            arr[i * 3 + 2] = r * Math.cos(phi);
        }
        return arr;
    }, [count, radius]);

    return (
        <points>
            <bufferGeometry>
                <bufferAttribute
                    attach="attributes-position"
                    array={positions}
                    count={count}
                    itemSize={3}
                />
            </bufferGeometry>
            <pointsMaterial color="#ffffff" size={0.6} sizeAttenuation transparent opacity={0.7} />
        </points>
    );
};




/* ── Main exported component ─────────────────────────────── */

export const SystemScene = ({
    systemData,
    selectedId,
    onSelect,
    showOrbitPaths,
    showLabels,
    zoomToSelected,
    colors,
}) => {
    const canvasStyle = useMemo(() => ({
        flexGrow: 1,
        background: SPACE_BG,
    }), []);

    const handleMissedClick = useCallback(() => {
        onSelect(null);
    }, [onSelect]);

    return (
        <Canvas
            style={canvasStyle}
            camera={{ position: [0, 25, 50], fov: 50, near: 0.1, far: 2000 }}
            onPointerMissed={handleMissedClick}
            gl={{ antialias: true, toneMapping: THREE.NoToneMapping }}
        >
            <color attach="background" args={[SPACE_BG]} />

            <OrbitControls
                enableDamping
                dampingFactor={0.08}
                minDistance={2}
                maxDistance={500}
                zoomToSelected={zoomToSelected}
                selectedId={selectedId}
                systemData={systemData}
            />

            <SceneContents
                systemData={systemData}
                selectedId={selectedId}
                onSelect={onSelect}
                showOrbitPaths={showOrbitPaths}
                showLabels={showLabels}
            />

            <BloomEffect threshold={0.85} strength={0.5} radius={0.4} />
        </Canvas>
    );
};
