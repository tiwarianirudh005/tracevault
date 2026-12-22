import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ArrowRight, ArrowUpRight, Lock, ShieldCheck } from 'lucide-react';
import {
    CornerBrackets,
    TraceVaultLogoMark,
    VaultShieldWatermark,
} from './BlueprintChrome';

function createRoundedRectShape(width, height, radius) {
    const hw = width / 2;
    const hh = height / 2;
    const r = Math.min(radius, hw, hh);
    const shape = new THREE.Shape();

    shape.moveTo(-hw + r, -hh);
    shape.lineTo(hw - r, -hh);
    shape.quadraticCurveTo(hw, -hh, hw, -hh + r);
    shape.lineTo(hw, hh - r);
    shape.quadraticCurveTo(hw, hh, hw - r, hh);
    shape.lineTo(-hw + r, hh);
    shape.quadraticCurveTo(-hw, hh, -hw, hh - r);
    shape.lineTo(-hw, -hh + r);
    shape.quadraticCurveTo(-hw, -hh, -hw + r, -hh);

    return shape;
}

function createBrushedMetalTexture(baseHex, streakLight, streakDark) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);

    for (let y = 0; y < 256; y += 1) {
        const wave = Math.sin(y * 1.7) * 0.5 + Math.cos(y * 0.63) * 0.5;
        ctx.fillStyle = wave > 0 ? streakLight : streakDark;
        ctx.globalAlpha = 0.08 + Math.abs(wave) * 0.14;
        ctx.fillRect(0, y, 256, 1);
    }

    ctx.globalAlpha = 1;
    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    if (THREE.SRGBColorSpace) {
        texture.colorSpace = THREE.SRGBColorSpace;
    }
    return texture;
}

function createRadialGlowTexture(stops) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 124);
    stops.forEach(([offset, color]) => grad.addColorStop(offset, color));
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);

    const texture = new THREE.CanvasTexture(canvas);
    texture.needsUpdate = true;
    return texture;
}

function createKeycapFaceTexture({ bg, border, textColor, accentColor, label }) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 256, 256);

    // Subtle inset hairline frame
    ctx.strokeStyle = border;
    ctx.lineWidth = 6;
    ctx.strokeRect(20, 20, 216, 216);

    // Corner precision ticks
    ctx.fillStyle = accentColor;
    ctx.beginPath();
    ctx.arc(54, 54, 12, 0, Math.PI * 2);
    ctx.fill();

    // Minimalist bar marks
    ctx.fillStyle = border;
    ctx.fillRect(148, 48, 56, 8);
    ctx.fillRect(172, 64, 32, 6);

    // Monospace keycap glyph
    ctx.fillStyle = textColor;
    ctx.font = '700 62px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 128, 152);

    const texture = new THREE.CanvasTexture(canvas);
    if (THREE.SRGBColorSpace) {
        texture.colorSpace = THREE.SRGBColorSpace;
    }
    texture.anisotropy = 4;
    return texture;
}

function buildVaultHardwareUnit(disposables) {
    const rootGroup = new THREE.Group();
    const textures = disposables.textures;

    const silverMap = createBrushedMetalTexture('#dce2ea', '#f8fafc', '#94a3b8');
    const slateMap = createBrushedMetalTexture('#283548', '#475569', '#0f172a');
    if (silverMap) textures.push(silverMap);
    if (slateMap) textures.push(slateMap);

    const silverMat = new THREE.MeshStandardMaterial({
        color: 0xe3e8ef,
        map: silverMap || undefined,
        metalness: 0.62,
        roughness: 0.34,
    });
    const machinedRimMat = new THREE.MeshStandardMaterial({
        color: 0xf1f5f9,
        metalness: 0.78,
        roughness: 0.24,
    });
    const slateMat = new THREE.MeshStandardMaterial({
        color: 0x2a374a,
        map: slateMap || undefined,
        metalness: 0.52,
        roughness: 0.42,
    });
    const darkRecessMat = new THREE.MeshStandardMaterial({
        color: 0x0f172a,
        metalness: 0.35,
        roughness: 0.55,
    });
    const emeraldLedMat = new THREE.MeshStandardMaterial({
        color: 0x34d399,
        emissive: 0x10b981,
        emissiveIntensity: 1.55,
        roughness: 0.2,
        metalness: 0.1,
    });
    const cyanLedMat = new THREE.MeshStandardMaterial({
        color: 0x22d3ee,
        emissive: 0x06b6d4,
        emissiveIntensity: 1.25,
        roughness: 0.2,
        metalness: 0.1,
    });

    // 1. Dark brushed-slate bottom plinth (gives layered floating chassis silhouette)
    const plinthShape = createRoundedRectShape(2.68, 1.98, 0.32);
    const plinthGeo = new THREE.ExtrudeGeometry(plinthShape, {
        depth: 0.12,
        bevelEnabled: true,
        bevelSegments: 3,
        steps: 1,
        bevelSize: 0.04,
        bevelThickness: 0.04,
    });
    plinthGeo.rotateX(-Math.PI / 2);
    plinthGeo.center();
    const plinthMesh = new THREE.Mesh(plinthGeo, slateMat);
    plinthMesh.position.y = -0.22;
    rootGroup.add(plinthMesh);

    // 2. Main rounded chamfered matte-silver metallic base slab
    const baseShape = createRoundedRectShape(2.96, 2.22, 0.36);
    const baseGeo = new THREE.ExtrudeGeometry(baseShape, {
        depth: 0.24,
        bevelEnabled: true,
        bevelSegments: 5,
        steps: 1,
        bevelSize: 0.075,
        bevelThickness: 0.07,
    });
    baseGeo.rotateX(-Math.PI / 2);
    baseGeo.center();
    const baseMesh = new THREE.Mesh(baseGeo, silverMat);
    baseMesh.position.y = 0;
    rootGroup.add(baseMesh);

    // 3. Recessed brushed-slate top deck plate
    const deckShape = createRoundedRectShape(2.44, 1.72, 0.24);
    const deckGeo = new THREE.ExtrudeGeometry(deckShape, {
        depth: 0.03,
        bevelEnabled: true,
        bevelSegments: 2,
        steps: 1,
        bevelSize: 0.02,
        bevelThickness: 0.015,
    });
    deckGeo.rotateX(-Math.PI / 2);
    deckGeo.center();
    const deckMesh = new THREE.Mesh(deckGeo, slateMat);
    deckMesh.position.y = 0.19;
    rootGroup.add(deckMesh);

    // Hairline machined trim ring around the deck edge
    const trimShape = createRoundedRectShape(2.54, 1.82, 0.27);
    const trimHole = createRoundedRectShape(2.44, 1.72, 0.24);
    trimShape.holes.push(trimHole);
    const trimGeo = new THREE.ExtrudeGeometry(trimShape, {
        depth: 0.016,
        bevelEnabled: false,
    });
    trimGeo.rotateX(-Math.PI / 2);
    trimGeo.center();
    const trimMesh = new THREE.Mesh(trimGeo, machinedRimMat);
    trimMesh.position.y = 0.195;
    rootGroup.add(trimMesh);

    // 4 corner precision socket screws
    const screwGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.03, 20);
    const screwSlotGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.034, 6);
    const screwOffsets = [
        [-1.34, 0.198, -0.96],
        [1.34, 0.198, -0.96],
        [-1.34, 0.198, 0.96],
        [1.34, 0.198, 0.96],
    ];
    screwOffsets.forEach(([x, y, z]) => {
        const screw = new THREE.Mesh(screwGeo, machinedRimMat);
        screw.position.set(x, y, z);
        rootGroup.add(screw);
        const slot = new THREE.Mesh(screwSlotGeo, darkRecessMat);
        slot.position.set(x, y + 0.002, z);
        rootGroup.add(slot);
    });

    // Side ventilation grooves (left and right flanks)
    const finGeo = new THREE.BoxGeometry(0.04, 0.055, 0.14);
    for (let i = -2; i <= 2; i += 1) {
        const finLeft = new THREE.Mesh(finGeo, darkRecessMat);
        finLeft.position.set(-1.545, 0, i * 0.26);
        rootGroup.add(finLeft);

        const finRight = new THREE.Mesh(finGeo, darkRecessMat);
        finRight.position.set(1.545, 0, i * 0.26);
        rootGroup.add(finRight);
    }

    // Front chamfer status LED strip
    const ledBezelGeo = new THREE.BoxGeometry(0.76, 0.072, 0.045);
    const ledBezel = new THREE.Mesh(ledBezelGeo, darkRecessMat);
    ledBezel.position.set(0, 0.015, 1.175);
    rootGroup.add(ledBezel);

    const ledPipGeo = new THREE.BoxGeometry(0.14, 0.026, 0.02);
    const ledPositions = [
        { x: -0.22, mat: emeraldLedMat },
        { x: 0, mat: cyanLedMat },
        { x: 0.22, mat: emeraldLedMat },
    ];
    ledPositions.forEach(({ x, mat }) => {
        const pip = new THREE.Mesh(ledPipGeo, mat);
        pip.position.set(x, 0.015, 1.196);
        rootGroup.add(pip);
    });

    // Left deck engraved status bar
    const barPlateGeo = new THREE.BoxGeometry(0.28, 0.02, 0.06);
    const barPlate = new THREE.Mesh(barPlateGeo, machinedRimMat);
    barPlate.position.set(-0.96, 0.22, 0.62);
    rootGroup.add(barPlate);

    const dotGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.022, 16);
    const deckDot = new THREE.Mesh(dotGeo, emeraldLedMat);
    deckDot.position.set(-1.05, 0.22, -0.62);
    rootGroup.add(deckDot);

    // 4. Raised rotating precision dial / lock ring assembly
    const collarBaseGeo = new THREE.CylinderGeometry(0.76, 0.85, 0.14, 64);
    const collarBase = new THREE.Mesh(collarBaseGeo, darkRecessMat);
    collarBase.position.y = 0.27;
    rootGroup.add(collarBase);

    // Emerald status LED glow ring
    const ledRingGeo = new THREE.TorusGeometry(0.73, 0.022, 16, 72);
    ledRingGeo.rotateX(Math.PI / 2);
    const ledRing = new THREE.Mesh(ledRingGeo, emeraldLedMat);
    ledRing.position.y = 0.345;
    rootGroup.add(ledRing);

    // Soft additive emerald halo on the deck around the dial
    const haloTex = createRadialGlowTexture([
        [0, 'rgba(16, 185, 129, 0.42)'],
        [0.42, 'rgba(6, 182, 212, 0.18)'],
        [0.75, 'rgba(16, 185, 129, 0.04)'],
        [1, 'rgba(16, 185, 129, 0)'],
    ]);
    if (haloTex) {
        textures.push(haloTex);
        const haloMat = new THREE.MeshBasicMaterial({
            map: haloTex,
            transparent: true,
            depthWrite: false,
            opacity: 0.72,
        });
        const haloPlane = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 2.1), haloMat);
        haloPlane.rotation.x = -Math.PI / 2;
        haloPlane.position.y = 0.222;
        rootGroup.add(haloPlane);
    }

    // Rotating precision dial group
    const dialGroup = new THREE.Group();
    dialGroup.position.y = 0.41;

    const dialBodyGeo = new THREE.CylinderGeometry(0.66, 0.695, 0.15, 64);
    const dialBody = new THREE.Mesh(dialBodyGeo, silverMat);
    dialGroup.add(dialBody);

    const dialBevelGeo = new THREE.TorusGeometry(0.655, 0.024, 14, 64);
    dialBevelGeo.rotateX(Math.PI / 2);
    const dialBevel = new THREE.Mesh(dialBevelGeo, machinedRimMat);
    dialBevel.position.y = 0.068;
    dialGroup.add(dialBevel);

    // 24 precision knurled tick detents around perimeter
    const tickGeo = new THREE.BoxGeometry(0.024, 0.10, 0.048);
    const numTicks = 24;
    for (let i = 0; i < numTicks; i += 1) {
        const angle = (i / numTicks) * Math.PI * 2;
        const isMajor = i % 6 === 0;
        const tick = new THREE.Mesh(
            tickGeo,
            i === 0 ? cyanLedMat : isMajor ? darkRecessMat : slateMat
        );
        const r = 0.682;
        tick.position.set(Math.sin(angle) * r, 0, Math.cos(angle) * r);
        tick.rotation.y = angle;
        tick.scale.set(isMajor ? 1.35 : 0.9, isMajor ? 1.1 : 0.85, 1);
        dialGroup.add(tick);
    }

    // Inner recessed dark vault core cap
    const coreGeo = new THREE.CylinderGeometry(0.47, 0.47, 0.162, 56);
    const coreMesh = new THREE.Mesh(coreGeo, darkRecessMat);
    dialGroup.add(coreMesh);

    // Thin cyan precision ring inside the dark core
    const innerRingGeo = new THREE.TorusGeometry(0.43, 0.011, 12, 64);
    innerRingGeo.rotateX(Math.PI / 2);
    const innerRing = new THREE.Mesh(innerRingGeo, cyanLedMat);
    innerRing.position.y = 0.084;
    dialGroup.add(innerRing);

    // Raised TraceVault geometric emblem inside the dial cap
    const emblemNodeGeo = new THREE.CylinderGeometry(0.046, 0.046, 0.036, 20);
    const emblemCoords = [
        [-0.14, 0.095, -0.14],
        [0.16, 0.095, 0],
        [-0.14, 0.095, 0.14],
    ];
    emblemCoords.forEach(([x, y, z], idx) => {
        const node = new THREE.Mesh(emblemNodeGeo, idx === 1 ? emeraldLedMat : machinedRimMat);
        node.position.set(x, y, z);
        dialGroup.add(node);
    });

    const linkGeoA = new THREE.BoxGeometry(0.16, 0.022, 0.024);
    const linkTop = new THREE.Mesh(linkGeoA, machinedRimMat);
    linkTop.position.set(-0.06, 0.093, -0.14);
    dialGroup.add(linkTop);

    const linkBottom = new THREE.Mesh(linkGeoA, machinedRimMat);
    linkBottom.position.set(-0.06, 0.093, 0.14);
    dialGroup.add(linkBottom);

    const diagGeo = new THREE.BoxGeometry(0.24, 0.022, 0.022);
    const diag1 = new THREE.Mesh(diagGeo, machinedRimMat);
    diag1.position.set(0.08, 0.093, -0.07);
    diag1.rotation.y = -Math.PI / 4;
    dialGroup.add(diag1);

    const diag2 = new THREE.Mesh(diagGeo, machinedRimMat);
    diag2.position.set(0.08, 0.093, 0.07);
    diag2.rotation.y = Math.PI / 4;
    dialGroup.add(diag2);

    const diagStem = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.022, 0.022), machinedRimMat);
    diagStem.position.set(-0.06, 0.093, 0);
    diagStem.rotation.y = -Math.PI / 3;
    dialGroup.add(diagStem);

    rootGroup.add(dialGroup);

    // 5. Three floating compliance keycap / node blocks
    const keycapSpecs = [
        {
            label: 'AUD',
            position: new THREE.Vector3(-1.82, 0.88, -0.58),
            rot: new THREE.Euler(0.18, 0.24, -0.08),
            bodyMat: silverMat,
            accentMat: emeraldLedMat,
            face: {
                bg: '#f1f5f9',
                border: '#cbd5e1',
                textColor: '#0f172a',
                accentColor: '#10b981',
                label: 'AUD',
            },
            anchor: new THREE.Vector3(-1.05, 0.25, -0.45),
            phase: 0,
        },
        {
            label: 'TWG',
            position: new THREE.Vector3(1.86, 1.04, -0.34),
            rot: new THREE.Euler(0.14, -0.34, 0.06),
            bodyMat: slateMat,
            accentMat: cyanLedMat,
            face: {
                bg: '#1e293b',
                border: '#475569',
                textColor: '#f8fafc',
                accentColor: '#22d3ee',
                label: 'TWG',
            },
            anchor: new THREE.Vector3(1.06, 0.28, -0.3),
            phase: 2.1,
        },
        {
            label: 'PII',
            position: new THREE.Vector3(1.52, 0.34, 1.24),
            rot: new THREE.Euler(0.24, -0.2, 0.05),
            bodyMat: silverMat,
            accentMat: emeraldLedMat,
            face: {
                bg: '#f8fafc',
                border: '#cbd5e1',
                textColor: '#0f172a',
                accentColor: '#10b981',
                label: 'PII',
            },
            anchor: new THREE.Vector3(0.86, 0.2, 0.64),
            phase: 4.2,
        },
    ];

    const keycapShape = createRoundedRectShape(0.62, 0.62, 0.12);
    const keycapGeo = new THREE.ExtrudeGeometry(keycapShape, {
        depth: 0.14,
        bevelEnabled: true,
        bevelSegments: 3,
        steps: 1,
        bevelSize: 0.032,
        bevelThickness: 0.032,
    });
    keycapGeo.rotateX(-Math.PI / 2);
    keycapGeo.center();

    const capTopGeo = new THREE.PlaneGeometry(0.50, 0.50);
    const pipGeo = new THREE.BoxGeometry(0.18, 0.025, 0.045);

    const floatingNodes = keycapSpecs.map((spec) => {
        const nodeGroup = new THREE.Group();
        nodeGroup.position.copy(spec.position);
        nodeGroup.rotation.copy(spec.rot);

        const body = new THREE.Mesh(keycapGeo, spec.bodyMat);
        nodeGroup.add(body);

        const faceTex = createKeycapFaceTexture(spec.face);
        if (faceTex) {
            textures.push(faceTex);
            const faceMat = new THREE.MeshStandardMaterial({
                map: faceTex,
                roughness: 0.35,
                metalness: 0.1,
            });
            const faceMesh = new THREE.Mesh(capTopGeo, faceMat);
            faceMesh.rotation.x = -Math.PI / 2;
            faceMesh.position.y = 0.105;
            nodeGroup.add(faceMesh);
        }

        const sidePip = new THREE.Mesh(pipGeo, spec.accentMat);
        sidePip.position.set(0, -0.01, 0.342);
        nodeGroup.add(sidePip);

        // Subtle architectural hairline tether connecting keycap to vault slab
        const lineGeo = new THREE.BufferGeometry().setFromPoints([
            spec.anchor,
            spec.position.clone().add(new THREE.Vector3(0, -0.08, 0)),
        ]);
        const lineMat = new THREE.LineBasicMaterial({
            color: 0x64748b,
            transparent: true,
            opacity: 0.32,
        });
        const tether = new THREE.Line(lineGeo, lineMat);
        rootGroup.add(tether);
        rootGroup.add(nodeGroup);

        return {
            group: nodeGroup,
            basePos: spec.position.clone(),
            baseRot: spec.rot.clone(),
            anchor: spec.anchor,
            lineGeo,
            phase: spec.phase,
        };
    });

    // Subtle soft studio contact shadow floating underneath the unit
    const shadowTex = createRadialGlowTexture([
        [0, 'rgba(15, 23, 42, 0.22)'],
        [0.48, 'rgba(15, 23, 42, 0.09)'],
        [0.82, 'rgba(15, 23, 42, 0.02)'],
        [1, 'rgba(15, 23, 42, 0)'],
    ]);
    let shadowPlane = null;
    if (shadowTex) {
        textures.push(shadowTex);
        const shadowMat = new THREE.MeshBasicMaterial({
            map: shadowTex,
            transparent: true,
            depthWrite: false,
            opacity: 0.9,
        });
        shadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(5.1, 3.6), shadowMat);
        shadowPlane.rotation.x = -Math.PI / 2;
        shadowPlane.position.y = -1.08;
    }

    return {
        rootGroup,
        dialGroup,
        ledRing,
        emeraldLedMat,
        floatingNodes,
        shadowPlane,
    };
}

function VaultHardwareFallback() {
    return (
        <div className="tv-vault-fallback" aria-hidden="true">
            <svg viewBox="0 0 460 360" fill="none" className="tv-vault-fallback-svg">
                <ellipse cx="230" cy="284" rx="146" ry="32" fill="#0F172A" opacity="0.09" />

                {/* Floating keycap nodes */}
                <g className="tv-fallback-node is-a">
                    <rect x="44" y="64" width="66" height="58" rx="10" fill="#F1F5F9" stroke="#CBD5E1" strokeWidth="1.5" />
                    <circle cx="62" cy="81" r="4" fill="#10B981" />
                    <text x="77" y="106" textAnchor="middle" fill="#0F172A" fontSize="13" fontWeight="700" fontFamily="ui-monospace, monospace">AUD</text>
                </g>
                <g className="tv-fallback-node is-b">
                    <rect x="352" y="54" width="66" height="58" rx="10" fill="#1E293B" stroke="#475569" strokeWidth="1.5" />
                    <circle cx="370" cy="71" r="4" fill="#22D3EE" />
                    <text x="385" y="96" textAnchor="middle" fill="#F8FAFC" fontSize="13" fontWeight="700" fontFamily="ui-monospace, monospace">TWG</text>
                </g>
                <g className="tv-fallback-node is-c">
                    <rect x="338" y="218" width="64" height="54" rx="10" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.5" />
                    <circle cx="356" cy="235" r="4" fill="#10B981" />
                    <text x="370" y="258" textAnchor="middle" fill="#0F172A" fontSize="13" fontWeight="700" fontFamily="ui-monospace, monospace">PII</text>
                </g>

                {/* Tethers */}
                <line x1="110" y1="108" x2="152" y2="150" stroke="#64748B" strokeWidth="1" strokeDasharray="3 4" opacity="0.45" />
                <line x1="352" y1="98" x2="306" y2="146" stroke="#64748B" strokeWidth="1" strokeDasharray="3 4" opacity="0.45" />
                <line x1="338" y1="230" x2="294" y2="210" stroke="#64748B" strokeWidth="1" strokeDasharray="3 4" opacity="0.45" />

                {/* Isometric base slab */}
                <path d="M98 190 L230 124 L362 190 L230 256 Z" fill="#1E293B" />
                <path d="M98 190 L230 256 L230 278 L98 212 Z" fill="#334155" />
                <path d="M362 190 L230 256 L230 278 L362 212 Z" fill="#0F172A" />

                <path d="M88 176 L230 105 L372 176 L230 247 Z" fill="#E2E8F0" stroke="#CBD5E1" strokeWidth="1.2" />
                <path d="M88 176 L230 247 L230 264 L88 193 Z" fill="#CBD5E1" />
                <path d="M372 176 L230 247 L230 264 L372 193 Z" fill="#94A3B8" />

                {/* Top recessed deck */}
                <path d="M122 176 L230 122 L338 176 L230 230 Z" fill="#283548" />

                {/* Precision dial & LED ring */}
                <ellipse cx="230" cy="176" rx="64" ry="34" fill="#0F172A" stroke="#10B981" strokeWidth="2.5" />
                <ellipse cx="230" cy="166" rx="52" ry="27" fill="#E2E8F0" stroke="#F8FAFC" strokeWidth="1.2" />
                <ellipse cx="230" cy="166" rx="35" ry="18" fill="#0F172A" stroke="#22D3EE" strokeWidth="1.2" />
                <circle cx="218" cy="160" r="3.2" fill="#F8FAFC" />
                <circle cx="244" cy="166" r="3.2" fill="#34D399" />
                <circle cx="218" cy="173" r="3.2" fill="#F8FAFC" />
                <path d="M218 160 L244 166 L218 173" stroke="#E2E8F0" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />

                {/* Front LED pills */}
                <rect x="148" y="216" width="12" height="4" rx="2" fill="#10B981" />
                <rect x="166" y="225" width="12" height="4" rx="2" fill="#22D3EE" />
                <rect x="184" y="234" width="12" height="4" rx="2" fill="#10B981" />
            </svg>
        </div>
    );
}

function Landing3D({
    onGoToAuth,
    onSkipToDashboard,
    onNavigateView = null,
    hasAuditResult = false,
    auditFindingsCount = 0,
}) {
    const stageRef = useRef(null);
    const canvasRef = useRef(null);
    const [webglFailed, setWebglFailed] = useState(false);
    const [reducedMotion, setReducedMotion] = useState(false);

    useEffect(() => {
        const container = stageRef.current;
        const canvas = canvasRef.current;
        if (!container || !canvas || webglFailed) {
            return undefined;
        }

        const motionQuery = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
            ? window.matchMedia('(prefers-reduced-motion: reduce)')
            : null;
        const prefersReduced = Boolean(motionQuery && motionQuery.matches);
        setReducedMotion(prefersReduced);

        let renderer = null;
        let scene = null;
        let camera = null;
        let rafId = null;
        let resizeObserver = null;
        let disposed = false;

        let handleContextLost = null;
        let updateSize = null;
        let handlePointerMove = null;
        let handlePointerLeave = null;

        const disposables = { textures: [] };

        try {
            renderer = new THREE.WebGLRenderer({
                canvas,
                alpha: true,
                antialias: true,
                powerPreference: 'high-performance',
            });
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            if (THREE.SRGBColorSpace) {
                renderer.outputColorSpace = THREE.SRGBColorSpace;
            }
            if (THREE.ACESFilmicToneMapping) {
                renderer.toneMapping = THREE.ACESFilmicToneMapping;
                renderer.toneMappingExposure = 1.08;
            }
            renderer.setClearColor(0x000000, 0);

            handleContextLost = (event) => {
                event.preventDefault();
                if (!disposed) {
                    setWebglFailed(true);
                }
            };
            canvas.addEventListener('webglcontextlost', handleContextLost, false);

            scene = new THREE.Scene();

            const initWidth = Math.max(container.clientWidth || 560, 260);
            const initHeight = Math.max(container.clientHeight || 420, 240);

            camera = new THREE.PerspectiveCamera(33, initWidth / initHeight, 0.1, 60);
            camera.position.set(0.1, 2.35, 7.6);
            camera.lookAt(0, 0.14, 0);

            renderer.setSize(initWidth, initHeight, false);

            // Soft studio lighting rig
            const hemiLight = new THREE.HemisphereLight(0xffffff, 0xcbd5e1, 1.45);
            scene.add(hemiLight);

            const keyLight = new THREE.DirectionalLight(0xffffff, 1.6);
            keyLight.position.set(-4.5, 7.5, 6.2);
            scene.add(keyLight);

            const rimLight = new THREE.DirectionalLight(0xdbeafe, 1.05);
            rimLight.position.set(5.8, 4.2, -5.2);
            scene.add(rimLight);

            const fillLight = new THREE.DirectionalLight(0xf1f5f9, 0.65);
            fillLight.position.set(4.0, -2.5, 5.0);
            scene.add(fillLight);

            const ledPoint = new THREE.PointLight(0x10b981, 0.55, 7);
            ledPoint.position.set(0, 0.85, 0.35);
            scene.add(ledPoint);

            const hardware = buildVaultHardwareUnit(disposables);
            hardware.rootGroup.rotation.set(0.14, -0.34, 0);
            scene.add(hardware.rootGroup);

            if (hardware.shadowPlane) {
                scene.add(hardware.shadowPlane);
            }

            // Responsive sizing
            updateSize = () => {
                if (!container || !renderer || !camera || disposed) return;
                const w = Math.max(container.clientWidth || 560, 260);
                const h = Math.max(container.clientHeight || 420, 240);
                camera.aspect = w / h;
                // Subtle pull-back on narrower containers so the full hardware unit always stays framed
                const zoom = w < 460 ? 8.8 : w < 580 ? 8.1 : 7.45;
                camera.position.z = zoom;
                camera.updateProjectionMatrix();
                renderer.setSize(w, h, false);
                if (prefersReduced) {
                    renderer.render(scene, camera);
                }
            };

            updateSize();

            if (typeof ResizeObserver !== 'undefined') {
                resizeObserver = new ResizeObserver(updateSize);
                resizeObserver.observe(container);
            }
            window.addEventListener('resize', updateSize);

            // Pointer parallax tracking (subtle studio tilt)
            const pointer = { targetX: 0, targetY: 0, currentX: 0, currentY: 0 };
            handlePointerMove = (event) => {
                const xNorm = (event.clientX / Math.max(window.innerWidth, 1)) * 2 - 1;
                const yNorm = (event.clientY / Math.max(window.innerHeight, 1)) * 2 - 1;
                pointer.targetX = Math.max(-1, Math.min(1, xNorm));
                pointer.targetY = Math.max(-1, Math.min(1, yNorm));
            };
            handlePointerLeave = () => {
                pointer.targetX = 0;
                pointer.targetY = 0;
            };

            if (!prefersReduced) {
                window.addEventListener('pointermove', handlePointerMove, { passive: true });
                document.addEventListener('mouseleave', handlePointerLeave);
            }

            // Render loop
            const startTime = performance.now();
            const renderFrame = (now) => {
                if (disposed) return;
                try {
                    const t = (now - startTime) * 0.001;

                    pointer.currentX += (pointer.targetX - pointer.currentX) * 0.055;
                    pointer.currentY += (pointer.targetY - pointer.currentY) * 0.055;

                    const floatOffset = Math.sin(t * 0.85) * 0.085;
                    hardware.rootGroup.position.y = floatOffset + 0.08;
                    hardware.rootGroup.rotation.y = -0.34 + Math.sin(t * 0.35) * 0.07 + pointer.currentX * 0.24;
                    hardware.rootGroup.rotation.x = 0.14 + Math.cos(t * 0.5) * 0.025 + pointer.currentY * 0.14;
                    hardware.rootGroup.rotation.z = -pointer.currentX * 0.03;

                    // Slow precision dial rotation
                    hardware.dialGroup.rotation.y = t * 0.38;

                    // Calm emerald LED breathing glow
                    hardware.emeraldLedMat.emissiveIntensity = 1.35 + Math.sin(t * 1.9) * 0.38;

                    // Independent subtle bobbing of the 3 compliance keycap nodes
                    hardware.floatingNodes.forEach((node) => {
                        const dy = Math.sin(t * 1.25 + node.phase) * 0.09;
                        const tilt = Math.cos(t * 0.9 + node.phase) * 0.04;
                        node.group.position.set(node.basePos.x, node.basePos.y + dy, node.basePos.z);
                        node.group.rotation.set(
                            node.baseRot.x + tilt,
                            node.baseRot.y + Math.sin(t * 0.6 + node.phase) * 0.06,
                            node.baseRot.z
                        );

                        // Keep hairline tethers attached accurately
                        const posAttr = node.lineGeo.attributes.position;
                        if (posAttr) {
                            posAttr.setXYZ(1, node.group.position.x, node.group.position.y - 0.08, node.group.position.z);
                            posAttr.needsUpdate = true;
                        }
                    });

                    if (hardware.shadowPlane) {
                        const s = 1 - floatOffset * 0.45;
                        hardware.shadowPlane.scale.set(s, s, 1);
                        hardware.shadowPlane.material.opacity = 0.88 - floatOffset * 0.9;
                    }

                    renderer.render(scene, camera);
                    rafId = window.requestAnimationFrame(renderFrame);
                } catch (_err) {
                    if (!disposed) {
                        setWebglFailed(true);
                    }
                }
            };

            if (prefersReduced) {
                hardware.rootGroup.position.y = 0.08;
                renderer.render(scene, camera);
            } else {
                rafId = window.requestAnimationFrame(renderFrame);
            }
        } catch (_err) {
            if (handleContextLost) {
                canvas.removeEventListener('webglcontextlost', handleContextLost, false);
            }
            if (renderer) {
                try {
                    renderer.dispose();
                } catch (_disposeErr) {
                    // Ignore dispose errors on failed WebGL context.
                }
            }
            setWebglFailed(true);
            return undefined;
        }

        // Complete cleanup & GPU resource disposal
        return () => {
            disposed = true;
            if (rafId !== null) {
                window.cancelAnimationFrame(rafId);
            }
            if (resizeObserver) {
                resizeObserver.disconnect();
            }
            if (updateSize) {
                window.removeEventListener('resize', updateSize);
            }
            if (handlePointerMove) {
                window.removeEventListener('pointermove', handlePointerMove);
            }
            if (handlePointerLeave) {
                document.removeEventListener('mouseleave', handlePointerLeave);
            }
            if (handleContextLost) {
                canvas.removeEventListener('webglcontextlost', handleContextLost, false);
            }

            if (scene) {
                scene.traverse((obj) => {
                    if (obj.geometry) {
                        obj.geometry.dispose();
                    }
                    if (obj.material) {
                        const materials = Array.isArray(obj.material) ? obj.material : [obj.material];
                        materials.forEach((mat) => {
                            if (mat.map) mat.map.dispose();
                            if (mat.bumpMap) mat.bumpMap.dispose();
                            if (mat.roughnessMap) mat.roughnessMap.dispose();
                            mat.dispose();
                        });
                    }
                });
            }

            disposables.textures.forEach((tex) => {
                if (tex && typeof tex.dispose === 'function') {
                    tex.dispose();
                }
            });

            if (renderer) {
                renderer.dispose();
            }
        };
    }, [webglFailed]);

    return (
        <div className="tv-studio-page tv-landing-page">
            <VaultShieldWatermark className="tv-landing-watermark" />
            <CornerBrackets />

            {/* Minimalist top index chrome */}
            <header className="tv-studio-topbar">
                <div className="tv-studio-brand">
                    <span className="tv-studio-brand-mark">
                        <TraceVaultLogoMark size={19} />
                    </span>
                    <span className="tv-studio-brand-name">TRACEVAULT</span>
                    <span className="tv-studio-brand-dot" aria-hidden="true" />
                    <span className="tv-studio-brand-tag">RELEASE GATEKEEPER</span>
                </div>

                <nav className="tv-page-nav tv-page-nav-studio" aria-label="Primary pages">
                    {[
                        { id: 'home', label: 'Home' },
                        { id: 'overview', label: 'Overview' },
                        {
                            id: 'audit',
                            label: 'Audit',
                            badge: hasAuditResult ? auditFindingsCount : null,
                        },
                        { id: 'guardrails', label: 'Guardrails' },
                    ].map((tab) => {
                        const isActive = tab.id === 'home';
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                className={`tv-page-nav-tab ${isActive ? 'is-active' : ''}`}
                                aria-current={isActive ? 'page' : undefined}
                                onClick={() => {
                                    if (onNavigateView) {
                                        onNavigateView(tab.id);
                                    } else if (tab.id !== 'home' && onSkipToDashboard) {
                                        onSkipToDashboard();
                                    }
                                }}
                            >
                                <span>{tab.label}</span>
                                {tab.badge !== null && tab.badge !== undefined && (
                                    <span className={`tv-page-nav-badge ${tab.badge > 0 ? 'has-findings' : ''}`}>
                                        {tab.badge}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </nav>

                <div className="tv-studio-index">
                    <span className="tv-studio-index-num">01 — 03</span>
                    <span className="tv-studio-index-sep" aria-hidden="true">/</span>
                    <span>ATLASSIAN FORGE + ROVO</span>
                </div>
            </header>

            {/* Main asymmetric studio hero */}
            <main className="tv-landing-main">
                <section className="tv-landing-copy" aria-label="TraceVault introduction">
                    <div className="tv-landing-meta-row">
                        <span className="tv-landing-status-pill">
                            <span className="tv-landing-status-dot" aria-hidden="true" />
                            <span>SYSTEM READY · V1.0</span>
                        </span>
                    </div>

                    <h1 className="tv-landing-title">
                        TRACE
                        <span className="tv-landing-title-light">VAULT</span>
                    </h1>

                    <p className="tv-landing-subtitle">
                        COMPLIANCE TRACEABILITY ENGINE · SOC2 &amp; ISO-13485
                    </p>

                    <p className="tv-landing-desc">
                        Deterministic release verification across Jira, Confluence, and Rovo.
                        Inspect Teamwork Graph specs, block unapproved shipments, and scrub
                        secrets before every audit.
                    </p>

                    <div className="tv-landing-actions">
                        <button
                            type="button"
                            className="tv-studio-btn tv-studio-btn-primary"
                            onClick={onGoToAuth}
                        >
                            <span>Sign In / Create Account</span>
                            <ArrowRight size={15} strokeWidth={1.85} />
                        </button>

                        <button
                            type="button"
                            className="tv-studio-btn tv-studio-btn-skip"
                            onClick={onSkipToDashboard}
                        >
                            <span>Skip to TraceVault Dashboard →</span>
                        </button>
                    </div>

                    <div className="tv-landing-specs" aria-label="Core capabilities">
                        <div className="tv-landing-spec">
                            <ShieldCheck size={13} strokeWidth={1.8} />
                            <span>SOC2 CC8.1 · ISO 7.3.6</span>
                        </div>
                        <div className="tv-landing-spec">
                            <Lock size={13} strokeWidth={1.8} />
                            <span>PRE-AUDIT PII GUARDRAILS</span>
                        </div>
                    </div>
                </section>

                <section
                    ref={stageRef}
                    className="tv-landing-stage"
                    aria-label="Interactive 3D Compliance Vault Hardware Unit"
                >
                    {/* Minimalist hairline framing tick inside stage */}
                    <div className="tv-stage-ring" aria-hidden="true" />

                    {/* Floating minimalist micro-callouts */}
                    <button
                        type="button"
                        className="tv-callout tv-callout-top"
                        onClick={onSkipToDashboard}
                        title="Open TraceVault Overview to run a live compliance audit"
                    >
                        <span className="tv-callout-dot is-emerald" aria-hidden="true" />
                        <span>RUN LIVE AUDIT</span>
                        <ArrowUpRight size={12} strokeWidth={2} />
                    </button>

                    <button
                        type="button"
                        className="tv-callout tv-callout-bottom"
                        onClick={onSkipToDashboard}
                        title="Open TraceVault Overview to inspect pre-audit PII guardrails"
                    >
                        <span className="tv-callout-dot is-cyan" aria-hidden="true" />
                        <span>PII GUARDRAILS</span>
                        <ArrowUpRight size={12} strokeWidth={2} />
                    </button>

                    {webglFailed ? (
                        <VaultHardwareFallback />
                    ) : (
                        <canvas
                            ref={canvasRef}
                            className="tv-landing-canvas"
                            aria-hidden="true"
                        />
                    )}

                    <div className="tv-stage-caption">
                        <span>
                            {webglFailed
                                ? 'SCHEMATIC FALLBACK VIEW · WEBGL UNAVAILABLE'
                                : reducedMotion
                                    ? 'STATIC ARCHITECTURAL MODEL · REDUCED MOTION'
                                    : 'COMPLIANCE VAULT UNIT · MOVE CURSOR TO TILT'}
                        </span>
                    </div>
                </section>
            </main>

            {/* Minimalist bottom metadata strip */}
            <footer className="tv-studio-bottombar">
                <div className="tv-studio-progress">
                    <span className="tv-studio-seg is-active" />
                    <span className="tv-studio-seg" />
                    <span className="tv-studio-seg" />
                    <span className="tv-studio-bottom-meta">ATLASSIAN FORGE + ROVO</span>
                </div>
                <span className="tv-studio-bottom-meta">JIRA · CONFLUENCE · TEAMWORK GRAPH</span>
            </footer>
        </div>
    );
}

export default Landing3D;
