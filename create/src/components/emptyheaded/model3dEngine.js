// Kaona Create v1.8.0 — 3D Objects (.GLB / .GLTF / .OBJ) & Audio-Reactive VJ 3D Primitives Engine
// Pure JS parsers (Wavefront .OBJ + Khronos glTF 2.0 / Binary .GLB) + WebGL2 Offscreen Depth Renderer.
// Zero external dependencies; runs identically in Browser, Electron, Export Worker & Node tests.

export const MODEL3D_PRIMITIVES = [
    { id: 'torusKnot', label: 'Nœud Torique Cyber (Torus Knot)', icon: '🪢' },
    { id: 'crystalGem', label: 'Cristal Facetté (Icosa Gem)', icon: '💎' },
    { id: 'vinyl3d', label: 'Vinyle 3D Sillonné', icon: '💿' },
    { id: 'cyberHead', label: 'Masque Poly-Cyber', icon: '🗿' },
    { id: 'mobiusStrip', label: 'Ruban Infini de Möbius', icon: '♾️' },
    { id: 'dnaHelix', label: 'Double Hélice ADN', icon: '🧬' },
    { id: 'wireSphere', label: 'Sphère Géodésique Arena', icon: '🌐' },
    { id: 'starMonolith', label: 'Étoile Merkaba / Octaèdre', icon: '✦' },
];

export const MODEL3D_MATERIALS = [
    { id: 'liquidChrome', index: 0, label: 'Chrome Liquide Iridescent' },
    { id: 'neonWireframe', index: 1, label: 'Fil de Fer Néon (VJ Wireframe)' },
    { id: 'hologram', index: 2, label: 'Hologramme Scanline Fresnel' },
    { id: 'crystalPrism', index: 3, label: 'Prisme Cristallin Réfractif' },
    { id: 'obsidianGold', index: 4, label: 'Obsidienne & Or Métallique' },
    { id: 'audioPlasma', index: 5, label: 'Plasma Émissif Audio-Réactif' },
];

export function isModel3DFileName(name = '') {
    return /\.(glb|gltf|obj)$/i.test(String(name || '').trim());
}

export function getModel3DMaterialIndex(materialId) {
    const found = MODEL3D_MATERIALS.find((m) => m.id === materialId);
    return found ? found.index : 0;
}

// ============================================================================
// Geometry Helpers: Bounding-Box Normalization & Triangulated Soup Packing
// ============================================================================

/**
 * Packs a list of triangles (`positions` length = 9 * triCount, optional `normals` length = 9 * triCount)
 * into an interleaved `Float32Array` of 9 floats per vertex: `[px, py, pz, nx, ny, nz, bx, by, bz]`,
 * normalizing positions to fit cleanly inside the unit sphere `[-1, 1]`.
 */
export function finalizeTriangleSoup(positions, normals = null, computeFlatNormalsIfMissing = true) {
    const vertCount = Math.floor((positions?.length || 0) / 3);
    const triCount = Math.floor(vertCount / 3);
    if (triCount <= 0) {
        return {
            interleaved: new Float32Array(0),
            vertexCount: 0,
            triangleCount: 0,
        };
    }

    let minX = Infinity;
    let minY = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    let maxZ = -Infinity;

    for (let i = 0; i < triCount * 9; i += 3) {
        const x = positions[i];
        const y = positions[i + 1];
        const z = positions[i + 2];
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (z < minZ) minZ = z;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (z > maxZ) maxZ = z;
    }

    const cx = 0.5 * (minX + maxX);
    const cy = 0.5 * (minY + maxY);
    const cz = 0.5 * (minZ + maxZ);
    let maxRadius = 1e-5;
    for (let i = 0; i < triCount * 9; i += 3) {
        const dx = positions[i] - cx;
        const dy = positions[i + 1] - cy;
        const dz = positions[i + 2] - cz;
        const r = Math.hypot(dx, dy, dz);
        if (r > maxRadius) maxRadius = r;
    }
    const invScale = 1.0 / maxRadius;

    const hasNormals = normals && normals.length >= triCount * 9;
    const out = new Float32Array(triCount * 3 * 9);
    const bary = [
        [1, 0, 0],
        [0, 1, 0],
        [0, 0, 1],
    ];

    for (let t = 0; t < triCount; t++) {
        const baseP = t * 9;
        const ax = (positions[baseP] - cx) * invScale;
        const ay = (positions[baseP + 1] - cy) * invScale;
        const az = (positions[baseP + 2] - cz) * invScale;
        const bx = (positions[baseP + 3] - cx) * invScale;
        const by = (positions[baseP + 4] - cy) * invScale;
        const bz = (positions[baseP + 5] - cz) * invScale;
        const dx = (positions[baseP + 6] - cx) * invScale;
        const dy = (positions[baseP + 7] - cy) * invScale;
        const dz = (positions[baseP + 8] - cz) * invScale;

        let fnx = 0;
        let fny = 0;
        let fnz = 1;
        if (!hasNormals && computeFlatNormalsIfMissing) {
            const e1x = bx - ax;
            const e1y = by - ay;
            const e1z = bz - az;
            const e2x = dx - ax;
            const e2y = dy - ay;
            const e2z = dz - az;
            const crx = e1y * e2z - e1z * e2y;
            const cry = e1z * e2x - e1x * e2z;
            const crz = e1x * e2y - e1y * e2x;
            const len = Math.hypot(crx, cry, crz) || 1;
            fnx = crx / len;
            fny = cry / len;
            fnz = crz / len;
        }

        const pts = [
            [ax, ay, az],
            [bx, by, bz],
            [dx, dy, dz],
        ];
        for (let k = 0; k < 3; k++) {
            const dst = (t * 3 + k) * 9;
            out[dst] = pts[k][0];
            out[dst + 1] = pts[k][1];
            out[dst + 2] = pts[k][2];
            if (hasNormals) {
                const nx = normals[baseP + k * 3];
                const ny = normals[baseP + k * 3 + 1];
                const nz = normals[baseP + k * 3 + 2];
                const nl = Math.hypot(nx, ny, nz) || 1;
                out[dst + 3] = nx / nl;
                out[dst + 4] = ny / nl;
                out[dst + 5] = nz / nl;
            } else {
                out[dst + 3] = fnx;
                out[dst + 4] = fny;
                out[dst + 5] = fnz;
            }
            out[dst + 6] = bary[k][0];
            out[dst + 7] = bary[k][1];
            out[dst + 8] = bary[k][2];
        }
    }

    return {
        interleaved: out,
        vertexCount: triCount * 3,
        triangleCount: triCount,
    };
}

function buildSoupFromIndexed(verts, norms, indices, faceted = false) {
    const posOut = [];
    const normOut = norms && !faceted ? [] : null;
    for (let i = 0; i + 2 < indices.length; i += 3) {
        const i0 = indices[i] * 3;
        const i1 = indices[i + 1] * 3;
        const i2 = indices[i + 2] * 3;
        posOut.push(
            verts[i0], verts[i0 + 1], verts[i0 + 2],
            verts[i1], verts[i1 + 1], verts[i1 + 2],
            verts[i2], verts[i2 + 1], verts[i2 + 2],
        );
        if (normOut) {
            normOut.push(
                norms[i0], norms[i0 + 1], norms[i0 + 2],
                norms[i1], norms[i1 + 1], norms[i1 + 2],
                norms[i2], norms[i2 + 1], norms[i2 + 2],
            );
        }
    }
    return finalizeTriangleSoup(posOut, normOut, true);
}

// ============================================================================
// Wavefront .OBJ Parser
// ============================================================================

export function parseObjMesh(objText) {
    const lines = String(objText || '').split(/\r?\n/);
    const vList = [];
    const vnList = [];
    const outPos = [];
    const outNorm = [];
    let allHaveNormals = true;

    const resolveIdx = (raw, count) => {
        const idx = parseInt(raw, 10);
        if (!Number.isFinite(idx) || idx === 0) return -1;
        return idx > 0 ? idx - 1 : count + idx;
    };

    for (let li = 0; li < lines.length; li++) {
        const line = lines[li].trim();
        if (!line || line.startsWith('#')) continue;
        if (line.startsWith('v ')) {
            const parts = line.split(/\s+/);
            vList.push([
                parseFloat(parts[1]) || 0,
                parseFloat(parts[2]) || 0,
                parseFloat(parts[3]) || 0,
            ]);
        } else if (line.startsWith('vn ')) {
            const parts = line.split(/\s+/);
            vnList.push([
                parseFloat(parts[1]) || 0,
                parseFloat(parts[2]) || 0,
                parseFloat(parts[3]) || 0,
            ]);
        } else if (line.startsWith('f ')) {
            const parts = line.split(/\s+/).slice(1);
            if (parts.length < 3) continue;
            const faceVerts = parts.map((tok) => {
                const sub = tok.split('/');
                const vi = resolveIdx(sub[0], vList.length);
                const ni = sub.length >= 3 && sub[2] ? resolveIdx(sub[2], vnList.length) : -1;
                return { vi, ni };
            });

            for (let k = 1; k < faceVerts.length - 1; k++) {
                const tri = [faceVerts[0], faceVerts[k], faceVerts[k + 1]];
                if (tri.some((fv) => fv.vi < 0 || fv.vi >= vList.length)) continue;
                for (const fv of tri) {
                    const p = vList[fv.vi];
                    outPos.push(p[0], p[1], p[2]);
                    if (fv.ni >= 0 && fv.ni < vnList.length) {
                        const n = vnList[fv.ni];
                        outNorm.push(n[0], n[1], n[2]);
                    } else {
                        allHaveNormals = false;
                    }
                }
            }
        }
    }

    return finalizeTriangleSoup(outPos, allHaveNormals && outNorm.length === outPos.length ? outNorm : null, true);
}

// ============================================================================
// Khronos glTF 2.0 (.GLB Binary & .GLTF Embedded JSON) Parser
// ============================================================================

function mat4Identity() {
    return [
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        0, 0, 0, 1,
    ];
}

function mat4Multiply(a, b) {
    const out = new Array(16).fill(0);
    for (let col = 0; col < 4; col++) {
        for (let row = 0; row < 4; row++) {
            out[col * 4 + row] =
                a[0 * 4 + row] * b[col * 4 + 0] +
                a[1 * 4 + row] * b[col * 4 + 1] +
                a[2 * 4 + row] * b[col * 4 + 2] +
                a[3 * 4 + row] * b[col * 4 + 3];
        }
    }
    return out;
}

function mat4FromTRS(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
    const [x, y, z, w] = q;
    const x2 = x + x;
    const y2 = y + y;
    const z2 = z + z;
    const xx = x * x2;
    const xy = x * y2;
    const xz = x * z2;
    const yy = y * y2;
    const yz = y * z2;
    const zz = z * z2;
    const wx = w * x2;
    const wy = w * y2;
    const wz = w * z2;
    const sx = s[0] ?? 1;
    const sy = s[1] ?? 1;
    const sz = s[2] ?? 1;
    return [
        (1 - (yy + zz)) * sx, (xy + wz) * sx, (xz - wy) * sx, 0,
        (xy - wz) * sy, (1 - (xx + zz)) * sy, (yz + wx) * sy, 0,
        (xz + wy) * sz, (yz - wx) * sz, (1 - (xx + yy)) * sz, 0,
        t[0] || 0, t[1] || 0, t[2] || 0, 1,
    ];
}

function transformPoint(m, x, y, z) {
    return [
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
    ];
}

function transformDir(m, x, y, z) {
    const nx = m[0] * x + m[4] * y + m[8] * z;
    const ny = m[1] * x + m[5] * y + m[9] * z;
    const nz = m[2] * x + m[6] * y + m[10] * z;
    const len = Math.hypot(nx, ny, nz) || 1;
    return [nx / len, ny / len, nz / len];
}

function decodeDataUriBytes(uri) {
    const m = /^data:[^;]+;base64,(.*)$/i.exec(String(uri || '').trim());
    if (!m) return null;
    const b64 = m[1];
    if (typeof Buffer !== 'undefined') {
        const buf = Buffer.from(b64, 'base64');
        return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
    }
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
}

function readGltfAccessor(json, buffers, accessorIdx) {
    const acc = json.accessors?.[accessorIdx];
    if (!acc) return null;
    const bv = json.bufferViews?.[acc.bufferView];
    if (!bv) return null;
    const bufBytes = buffers[bv.buffer || 0];
    if (!bufBytes) return null;

    const compCountMap = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
    const numComps = compCountMap[acc.type] || 1;
    const compType = acc.componentType;
    const byteMap = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
    const compBytes = byteMap[compType] || 4;
    const elemSize = numComps * compBytes;
    const stride = Number.isInteger(bv.byteStride) && bv.byteStride >= elemSize && bv.byteStride <= 252
        ? bv.byteStride
        : elemSize;
    const baseOffset = (Number.isInteger(bv.byteOffset) && bv.byteOffset > 0 ? bv.byteOffset : 0)
        + (Number.isInteger(acc.byteOffset) && acc.byteOffset > 0 ? acc.byteOffset : 0);
    // `count` comes from the file: never allocate more elements than the buffer holds.
    const available = bufBytes.byteLength - baseOffset >= elemSize
        ? Math.floor((bufBytes.byteLength - baseOffset - elemSize) / stride) + 1
        : 0;
    const declared = Number.isInteger(acc.count) && acc.count > 0 ? acc.count : 0;
    const count = Math.min(declared, available);
    if (count === 0) return null;

    const dv = new DataView(bufBytes.buffer, bufBytes.byteOffset, bufBytes.byteLength);
    const isFloat = compType === 5126;
    const out = isFloat ? new Float32Array(count * numComps) : new Uint32Array(count * numComps);

    for (let i = 0; i < count; i++) {
        const rowOff = baseOffset + i * stride;
        for (let c = 0; c < numComps; c++) {
            const off = rowOff + c * compBytes;
            if (off + compBytes > bufBytes.byteLength) break;
            let val = 0;
            if (compType === 5126) val = dv.getFloat32(off, true);
            else if (compType === 5125) val = dv.getUint32(off, true);
            else if (compType === 5123) val = dv.getUint16(off, true);
            else if (compType === 5122) val = dv.getInt16(off, true);
            else if (compType === 5121) val = dv.getUint8(off);
            else if (compType === 5120) val = dv.getInt8(off);
            out[i * numComps + c] = val;
        }
    }
    return { data: out, count, numComps };
}

// Un même maillage peut être instancié par des milliers de nœuds ; le total
// de triangles de la scène est donc plafonné (5 M), en plus des tailles de tampons.
export const MODEL3D_MAX_TRIANGLES = 5_000_000;

/**
 * Triangles qu'une scène glTF placera, comptés sur le JSON seul (nombre d'éléments des accesseurs),
 * avant de lire un seul sommet : même parcours que `parseGlbMesh` (nœuds de la scène, ou tous les
 * maillages à défaut), chaque nœud une fois.
 */
export function countGltfSceneTriangles(json) {
    const accessorCount = (idx) => {
        const n = Number(json?.accessors?.[idx]?.count);
        return Number.isFinite(n) && n > 0 ? n : 0;
    };
    const meshTriangles = (meshIdx) => {
        const mesh = json?.meshes?.[meshIdx];
        if (!mesh || !Array.isArray(mesh.primitives)) return 0;
        let t = 0;
        for (const prim of mesh.primitives) {
            if (prim?.mode !== undefined && prim.mode !== 4) continue;
            const pos = prim?.attributes?.POSITION;
            if (pos === undefined) continue;
            t += Math.floor((prim.indices !== undefined ? accessorCount(prim.indices) : accessorCount(pos)) / 3);
        }
        return t;
    };
    let total = 0;
    const visited = new Set();
    const stack = [];
    const sceneIdx = json?.scene ?? 0;
    const rootNodes = json?.scenes?.[sceneIdx]?.nodes;
    if (Array.isArray(rootNodes) && rootNodes.length > 0) {
        stack.push(...rootNodes);
        while (stack.length) {
            const nodeIdx = stack.pop();
            if (visited.has(nodeIdx)) continue;
            visited.add(nodeIdx);
            const node = json.nodes?.[nodeIdx];
            if (!node) continue;
            if (node.mesh !== undefined) total += meshTriangles(node.mesh);
            if (total > MODEL3D_MAX_TRIANGLES) return total;
            if (Array.isArray(node.children)) stack.push(...node.children);
        }
    } else if (Array.isArray(json?.meshes)) {
        for (let m = 0; m < json.meshes.length && total <= MODEL3D_MAX_TRIANGLES; m++) total += meshTriangles(m);
    }
    return total;
}

export function parseGlbMesh(bufferOrBytes) {
    const bytes = bufferOrBytes instanceof Uint8Array
        ? bufferOrBytes
        : new Uint8Array(bufferOrBytes);
    if (bytes.byteLength < 12) {
        throw new Error('Fichier 3D .GLB/.GLTF trop court ou invalide.');
    }

    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const magic = dv.getUint32(0, true);
    let json = null;
    const buffers = [];

    if (magic === 0x46546C67) {
        // Binary .GLB container ('glTF' magic)
        let offset = 12;
        let binChunk = null;
        const decoder = new TextDecoder('utf-8');
        while (offset + 8 <= bytes.byteLength) {
            const chunkLen = dv.getUint32(offset, true);
            const chunkType = dv.getUint32(offset + 4, true);
            const chunkStart = offset + 8;
            const chunkSlice = bytes.subarray(chunkStart, Math.min(bytes.byteLength, chunkStart + chunkLen));
            if (chunkType === 0x4E4F534A) {
                json = JSON.parse(decoder.decode(chunkSlice));
            } else if (chunkType === 0x004E4942 && !binChunk) {
                binChunk = chunkSlice;
            }
            offset = chunkStart + chunkLen;
        }
        if (!json) throw new Error('Chunk JSON manquant dans le fichier .GLB.');
        if (binChunk) buffers.push(binChunk);
    } else {
        // Plain JSON .gltf (with embedded base64 data URIs)
        const text = new TextDecoder('utf-8').decode(bytes);
        json = JSON.parse(text);
    }

    if (Array.isArray(json.buffers)) {
        json.buffers.forEach((bDef, idx) => {
            if (!buffers[idx] && bDef?.uri) {
                const decoded = decodeDataUriBytes(bDef.uri);
                if (decoded) buffers[idx] = decoded;
            }
        });
    }

    const sceneTriangles = countGltfSceneTriangles(json);
    if (sceneTriangles > MODEL3D_MAX_TRIANGLES) {
        throw new Error(`Modèle 3D trop lourd : plus de ${MODEL3D_MAX_TRIANGLES.toLocaleString('fr-FR')} triangles une fois les instances placées.`);
    }

    const outPos = [];
    const outNorm = [];
    let allPrimitivesHadNormals = true;
    // Second garde-fou pendant la construction (accesseur dont le nombre annoncé ment).
    let triangleBudget = MODEL3D_MAX_TRIANGLES;

    const appendMesh = (meshIdx, worldMat) => {
        const mesh = json.meshes?.[meshIdx];
        if (!mesh || !Array.isArray(mesh.primitives)) return;
        for (const prim of mesh.primitives) {
            if (prim.mode !== undefined && prim.mode !== 4) continue; // 4 = TRIANGLES
            const posAccIdx = prim.attributes?.POSITION;
            if (posAccIdx === undefined) continue;
            const posAcc = readGltfAccessor(json, buffers, posAccIdx);
            if (!posAcc || posAcc.count < 3) continue;

            const normAcc = prim.attributes?.NORMAL !== undefined
                ? readGltfAccessor(json, buffers, prim.attributes.NORMAL)
                : null;
            const idxAcc = prim.indices !== undefined
                ? readGltfAccessor(json, buffers, prim.indices)
                : null;

            const vertCount = posAcc.count;
            const triCount = Math.floor((idxAcc ? idxAcc.data.length : vertCount) / 3);
            triangleBudget -= triCount;
            if (triangleBudget < 0) {
                throw new Error(`Modèle 3D trop lourd : plus de ${MODEL3D_MAX_TRIANGLES.toLocaleString('fr-FR')} triangles une fois les instances placées.`);
            }
            const triIndices = idxAcc ? idxAcc.data : Array.from({ length: vertCount }, (_, i) => i);

            for (let i = 0; i + 2 < triIndices.length; i += 3) {
                const ids = [triIndices[i], triIndices[i + 1], triIndices[i + 2]];
                if (ids.some((id) => id >= vertCount)) continue;
                for (const vid of ids) {
                    const px = posAcc.data[vid * 3];
                    const py = posAcc.data[vid * 3 + 1];
                    const pz = posAcc.data[vid * 3 + 2];
                    const tp = transformPoint(worldMat, px, py, pz);
                    outPos.push(tp[0], tp[1], tp[2]);
                    if (normAcc && vid < normAcc.count) {
                        const nx = normAcc.data[vid * 3];
                        const ny = normAcc.data[vid * 3 + 1];
                        const nz = normAcc.data[vid * 3 + 2];
                        const tn = transformDir(worldMat, nx, ny, nz);
                        outNorm.push(tn[0], tn[1], tn[2]);
                    } else {
                        allPrimitivesHadNormals = false;
                    }
                }
            }
        }
    };

    const visitedNodes = new Set();
    const traverseNode = (nodeIdx, parentMat) => {
        if (visitedNodes.has(nodeIdx)) return;
        visitedNodes.add(nodeIdx);
        const node = json.nodes?.[nodeIdx];
        if (!node) return;
        const localMat = Array.isArray(node.matrix) && node.matrix.length === 16
            ? node.matrix
            : mat4FromTRS(node.translation, node.rotation, node.scale);
        const worldMat = mat4Multiply(parentMat, localMat);
        if (node.mesh !== undefined) {
            appendMesh(node.mesh, worldMat);
        }
        if (Array.isArray(node.children)) {
            for (const ch of node.children) traverseNode(ch, worldMat);
        }
    };

    const sceneIdx = json.scene ?? 0;
    const rootNodes = json.scenes?.[sceneIdx]?.nodes;
    if (Array.isArray(rootNodes) && rootNodes.length > 0) {
        for (const nIdx of rootNodes) traverseNode(nIdx, mat4Identity());
    } else if (Array.isArray(json.meshes)) {
        for (let m = 0; m < json.meshes.length; m++) appendMesh(m, mat4Identity());
    }

    return finalizeTriangleSoup(
        outPos,
        allPrimitivesHadNormals && outNorm.length === outPos.length ? outNorm : null,
        true,
    );
}

/**
 * Universal 3D file bytes dispatcher (.glb, .gltf, .obj).
 */
export function parseModel3DFileBytes(arrayBufferOrBytes, fileName = '') {
    const bytes = arrayBufferOrBytes instanceof Uint8Array
        ? arrayBufferOrBytes
        : new Uint8Array(arrayBufferOrBytes);
    const lower = String(fileName || '').toLowerCase();
    const isGlbMagic = bytes.byteLength >= 4
        && bytes[0] === 0x67 && bytes[1] === 0x6C && bytes[2] === 0x54 && bytes[3] === 0x46;

    if (isGlbMagic || lower.endsWith('.glb') || lower.endsWith('.gltf')) {
        return parseGlbMesh(bytes);
    }
    const text = new TextDecoder('utf-8').decode(bytes);
    const trimmed = text.trimStart();
    if (trimmed.startsWith('{') && trimmed.includes('"meshes"')) {
        return parseGlbMesh(bytes);
    }
    return parseObjMesh(text);
}

// ============================================================================
// 8 Procedural Audio-Reactive VJ 3D Primitives
// ============================================================================

function buildIcosahedronSubdivided(subdivisions = 1, faceted = true, deformFn = null) {
    const t = (1 + Math.sqrt(5)) / 2;
    const baseVerts = [
        [-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0],
        [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t],
        [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1],
    ].map(([x, y, z]) => {
        const l = Math.hypot(x, y, z);
        return [x / l, y / l, z / l];
    });

    let tris = [
        [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11],
        [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8],
        [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9],
        [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
    ];

    const midCache = new Map();
    const getMid = (a, b) => {
        const key = a < b ? `${a}_${b}` : `${b}_${a}`;
        if (midCache.has(key)) return midCache.get(key);
        const va = baseVerts[a];
        const vb = baseVerts[b];
        const mx = (va[0] + vb[0]) * 0.5;
        const my = (va[1] + vb[1]) * 0.5;
        const mz = (va[2] + vb[2]) * 0.5;
        const l = Math.hypot(mx, my, mz) || 1;
        const idx = baseVerts.length;
        baseVerts.push([mx / l, my / l, mz / l]);
        midCache.set(key, idx);
        return idx;
    };

    for (let s = 0; s < subdivisions; s++) {
        const next = [];
        for (const [a, b, c] of tris) {
            const ab = getMid(a, b);
            const bc = getMid(b, c);
            const ca = getMid(c, a);
            next.push([a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]);
        }
        tris = next;
    }

    const finalVerts = [];
    const finalNorms = [];
    for (const v of baseVerts) {
        const p = deformFn ? deformFn(v[0], v[1], v[2]) : v;
        finalVerts.push(p[0], p[1], p[2]);
        const nl = Math.hypot(p[0], p[1], p[2]) || 1;
        finalNorms.push(p[0] / nl, p[1] / nl, p[2] / nl);
    }
    const indices = [];
    for (const tri of tris) indices.push(tri[0], tri[1], tri[2]);
    return buildSoupFromIndexed(finalVerts, faceted ? null : finalNorms, indices, faceted);
}

function buildTorusKnotMesh(p = 2, q = 3, tubularSegs = 96, radialSegs = 16, tubeRadius = 0.24) {
    const verts = [];
    const norms = [];
    const indices = [];

    const knotPoint = (u) => {
        const cu = Math.cos(u);
        const su = Math.sin(u);
        const quOverP = (q / p) * u;
        const cs = Math.cos(quOverP);
        const r = 0.62 * (2 + cs) * 0.5;
        return [
            r * cu,
            r * su,
            0.62 * Math.sin(quOverP) * 0.5,
        ];
    };

    for (let i = 0; i <= tubularSegs; i++) {
        const u = (i / tubularSegs) * p * Math.PI * 2;
        const p0 = knotPoint(u);
        const p1 = knotPoint(u + 0.01);
        let tx = p1[0] - p0[0];
        let ty = p1[1] - p0[1];
        let tz = p1[2] - p0[2];
        const tl = Math.hypot(tx, ty, tz) || 1;
        tx /= tl; ty /= tl; tz /= tl;

        const p2 = knotPoint(u - 0.01);
        let nx = (p1[0] + p2[0]);
        let ny = (p1[1] + p2[1]);
        let nz = (p1[2] + p2[2]);
        // Cross tangent with normal candidate to form Frenet frame
        let bx = ty * nz - tz * ny;
        let by = tz * nx - tx * nz;
        let bz = tx * ny - ty * nx;
        const bl = Math.hypot(bx, by, bz) || 1;
        bx /= bl; by /= bl; bz /= bl;

        nx = by * tz - bz * ty;
        ny = bz * tx - bx * tz;
        nz = bx * ty - by * tx;

        for (let j = 0; j <= radialSegs; j++) {
            const v = (j / radialSegs) * Math.PI * 2;
            const cv = Math.cos(v);
            const sv = Math.sin(v);
            const rnx = cv * nx + sv * bx;
            const rny = cv * ny + sv * by;
            const rnz = cv * nz + sv * bz;
            verts.push(
                p0[0] + tubeRadius * rnx,
                p0[1] + tubeRadius * rny,
                p0[2] + tubeRadius * rnz,
            );
            norms.push(rnx, rny, rnz);
        }
    }

    const stride = radialSegs + 1;
    for (let i = 0; i < tubularSegs; i++) {
        for (let j = 0; j < radialSegs; j++) {
            const a = i * stride + j;
            const b = (i + 1) * stride + j;
            const c = (i + 1) * stride + (j + 1);
            const d = i * stride + (j + 1);
            indices.push(a, b, d, b, c, d);
        }
    }
    return buildSoupFromIndexed(verts, norms, indices, false);
}

function buildVinyl3DMesh() {
    const segs = 64;
    const rings = 8;
    const halfThick = 0.038;
    const innerR = 0.08;
    const outerR = 0.98;
    const pos = [];

    const addQuad = (p0, p1, p2, p3) => {
        pos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
    };

    for (let r = 0; r < rings; r++) {
        const r0 = innerR + (r / rings) * (outerR - innerR);
        const r1 = innerR + ((r + 1) / rings) * (outerR - innerR);
        const groove0 = halfThick + (r > 2 ? Math.sin(r * 5.0) * 0.008 : 0.012);
        const groove1 = halfThick + (r + 1 > 2 ? Math.sin((r + 1) * 5.0) * 0.008 : 0.012);

        for (let s = 0; s < segs; s++) {
            const a0 = (s / segs) * Math.PI * 2;
            const a1 = ((s + 1) / segs) * Math.PI * 2;
            const c0 = Math.cos(a0); const s0 = Math.sin(a0);
            const c1 = Math.cos(a1); const s1 = Math.sin(a1);

            // Top face
            addQuad(
                [r0 * c0, r0 * s0, groove0],
                [r1 * c0, r1 * s0, groove1],
                [r1 * c1, r1 * s1, groove1],
                [r0 * c1, r0 * s1, groove0],
            );
            // Bottom face
            addQuad(
                [r0 * c1, r0 * s1, -groove0],
                [r1 * c1, r1 * s1, -groove1],
                [r1 * c0, r1 * s0, -groove1],
                [r0 * c0, r0 * s0, -groove0],
            );

            if (r === rings - 1) {
                // Outer rim
                addQuad(
                    [outerR * c0, outerR * s0, -groove1],
                    [outerR * c1, outerR * s1, -groove1],
                    [outerR * c1, outerR * s1, groove1],
                    [outerR * c0, outerR * s0, groove1],
                );
            }
        }
    }
    return finalizeTriangleSoup(pos, null, true);
}

function buildMobiusStripMesh() {
    const uSegs = 80;
    const vSegs = 14;
    const pos = [];
    const pt = (u, v) => {
        const halfU = u * 0.5;
        const r = 1.0 + (v * 0.38) * Math.cos(halfU);
        return [
            r * Math.cos(u),
            r * Math.sin(u),
            (v * 0.38) * Math.sin(halfU),
        ];
    };
    for (let i = 0; i < uSegs; i++) {
        const u0 = (i / uSegs) * Math.PI * 2;
        const u1 = ((i + 1) / uSegs) * Math.PI * 2;
        for (let j = 0; j < vSegs; j++) {
            const v0 = -1 + (j / vSegs) * 2;
            const v1 = -1 + ((j + 1) / vSegs) * 2;
            const p00 = pt(u0, v0);
            const p10 = pt(u1, v0);
            const p11 = pt(u1, v1);
            const p01 = pt(u0, v1);
            // Double-sided triangles so Möbius strip shades properly from all angles
            pos.push(...p00, ...p10, ...p11, ...p00, ...p11, ...p01);
            pos.push(...p00, ...p11, ...p10, ...p00, ...p01, ...p11);
        }
    }
    return finalizeTriangleSoup(pos, null, true);
}

function buildDnaHelixMesh() {
    const pos = [];
    const turns = 2.5;
    const steps = 64;
    const strandR = 0.42;
    const tubeR = 0.075;
    const radSegs = 8;

    const addCylinder = (a, b, rad) => {
        const dx = b[0] - a[0];
        const dy = b[1] - a[1];
        const dz = b[2] - a[2];
        const len = Math.hypot(dx, dy, dz) || 1;
        const tx = dx / len; const ty = dy / len; const tz = dz / len;
        const up = Math.abs(ty) < 0.9 ? [0, 1, 0] : [1, 0, 0];
        let nx = ty * up[2] - tz * up[1];
        let ny = tz * up[0] - tx * up[2];
        let nz = tx * up[1] - ty * up[0];
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        const bx = ty * nz - tz * ny;
        const by = tz * nx - tx * nz;
        const bz = tx * ny - ty * nx;

        for (let s = 0; s < radSegs; s++) {
            const p0 = (s / radSegs) * Math.PI * 2;
            const p1 = ((s + 1) / radSegs) * Math.PI * 2;
            const c0 = Math.cos(p0); const s0 = Math.sin(p0);
            const c1 = Math.cos(p1); const s1 = Math.sin(p1);
            const off0 = [(c0 * nx + s0 * bx) * rad, (c0 * ny + s0 * by) * rad, (c0 * nz + s0 * bz) * rad];
            const off1 = [(c1 * nx + s1 * bx) * rad, (c1 * ny + s1 * by) * rad, (c1 * nz + s1 * bz) * rad];
            const v00 = [a[0] + off0[0], a[1] + off0[1], a[2] + off0[2]];
            const v01 = [a[0] + off1[0], a[1] + off1[1], a[2] + off1[2]];
            const v11 = [b[0] + off1[0], b[1] + off1[1], b[2] + off1[2]];
            const v10 = [b[0] + off0[0], b[1] + off0[1], b[2] + off0[2]];
            pos.push(...v00, ...v10, ...v11, ...v00, ...v11, ...v01);
        }
    };

    for (let i = 0; i < steps; i++) {
        const f0 = i / steps;
        const f1 = (i + 1) / steps;
        const a0 = f0 * turns * Math.PI * 2;
        const a1 = f1 * turns * Math.PI * 2;
        const y0 = (f0 - 0.5) * 2.2;
        const y1 = (f1 - 0.5) * 2.2;

        const s1a = [strandR * Math.cos(a0), y0, strandR * Math.sin(a0)];
        const s1b = [strandR * Math.cos(a1), y1, strandR * Math.sin(a1)];
        const s2a = [strandR * Math.cos(a0 + Math.PI), y0, strandR * Math.sin(a0 + Math.PI)];
        const s2b = [strandR * Math.cos(a1 + Math.PI), y1, strandR * Math.sin(a1 + Math.PI)];
        addCylinder(s1a, s1b, tubeR);
        addCylinder(s2a, s2b, tubeR);
        if (i % 4 === 0) {
            addCylinder(s1a, s2a, tubeR * 0.52);
        }
    }
    return finalizeTriangleSoup(pos, null, true);
}

function buildStarMonolithMesh() {
    // Stellated Octahedron (Merkaba dual tetrahedra)
    const pos = [];
    const addTetra = (s) => {
        const v = [
            [s, s, s],
            [s, -s, -s],
            [-s, s, -s],
            [-s, -s, s],
        ];
        const faces = s > 0
            ? [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]]
            : [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]];
        for (const [a, b, c] of faces) {
            pos.push(...v[a], ...v[b], ...v[c]);
        }
    };
    addTetra(1);
    addTetra(-1);
    return finalizeTriangleSoup(pos, null, true);
}

const proceduralCache = new Map();

export function buildProceduralMesh(primitiveId = 'torusKnot') {
    if (proceduralCache.has(primitiveId)) return proceduralCache.get(primitiveId);
    let mesh = null;
    switch (primitiveId) {
        case 'crystalGem':
            mesh = buildIcosahedronSubdivided(1, true, (x, y, z) => [x * 0.72, y * 1.28, z * 0.72]);
            break;
        case 'vinyl3d':
            mesh = buildVinyl3DMesh();
            break;
        case 'cyberHead':
            mesh = buildIcosahedronSubdivided(2, true, (x, y, z) => {
                // Sculpted low-poly cybernetic head/mask proportions: jaw taper, brow ridge, cranial dome
                const jawTaper = y < 0 ? 1.0 + y * 0.34 : 1.0 - y * 0.08;
                const cheek = z > 0.15 ? 1.0 + 0.12 * Math.cos(y * 3.2) : 0.92;
                const noseBridge = (z > 0.4 && Math.abs(x) < 0.24 && y > -0.35 && y < 0.35) ? 0.16 * (1 - Math.abs(x) / 0.24) : 0;
                return [
                    x * 0.76 * jawTaper * cheek,
                    y * 1.12,
                    z * 0.88 * jawTaper + noseBridge,
                ];
            });
            break;
        case 'mobiusStrip':
            mesh = buildMobiusStripMesh();
            break;
        case 'dnaHelix':
            mesh = buildDnaHelixMesh();
            break;
        case 'wireSphere':
            mesh = buildIcosahedronSubdivided(2, false);
            break;
        case 'starMonolith':
            mesh = buildStarMonolithMesh();
            break;
        case 'torusKnot':
        default:
            mesh = buildTorusKnotMesh(2, 3, 96, 16, 0.24);
            break;
    }
    proceduralCache.set(primitiveId, mesh);
    return mesh;
}

// ============================================================================
// Offscreen WebGL2 3D Renderer (Depth-Buffered, 6 VJ Shaders + Audio Deform)
// ============================================================================

const M3D_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec3 a_pos;
layout(location = 1) in vec3 a_norm;
layout(location = 2) in vec3 a_bary;

uniform mat4 u_mvp;
uniform mat3 u_normMat;
uniform float u_phase;
uniform float u_audioDeform;
uniform vec4 u_audioBands;

out vec3 v_worldPos;
out vec3 v_norm;
out vec3 v_bary;

void main() {
  vec3 p = a_pos;
  vec3 n = normalize(a_norm);
  if (u_audioDeform > 0.001) {
    float bass = u_audioBands.y * 0.75 + u_audioBands.x * 0.55;
    float mids = u_audioBands.z;
    float wave = sin(p.y * 7.5 + u_phase * 2.0) * cos(p.x * 6.0 - u_phase);
    float disp = u_audioDeform * (bass * 0.22 + wave * (0.06 + mids * 0.14));
    p += n * disp;
    float twist = u_audioDeform * bass * 0.65 * p.y;
    float ct = cos(twist);
    float st = sin(twist);
    p.xz = mat2(ct, -st, st, ct) * p.xz;
  }
  v_worldPos = p;
  v_norm = normalize(u_normMat * n);
  v_bary = a_bary;
  gl_Position = u_mvp * vec4(p, 1.0);
}`;

const M3D_FRAG = `#version 300 es
precision highp float;
in vec3 v_worldPos;
in vec3 v_norm;
in vec3 v_bary;

uniform int u_matMode;
uniform float u_wireOverlay;
uniform float u_phase;
uniform vec4 u_audioBands;
uniform vec3 u_c0;
uniform vec3 u_c1;
uniform vec3 u_c2;

out vec4 outColor;

float edgeFactor(vec3 bary, float widthPx) {
  vec3 d = fwidth(bary);
  vec3 a3 = smoothstep(vec3(0.0), d * widthPx, bary);
  return 1.0 - min(min(a3.x, a3.y), a3.z);
}

void main() {
  vec3 N = normalize(gl_FrontFacing ? v_norm : -v_norm);
  vec3 V = vec3(0.0, 0.0, 1.0);
  float fresnel = pow(1.0 - max(0.0, dot(N, V)), 2.6);

  vec3 L1 = normalize(vec3(0.65, 0.72, 0.85));
  vec3 L2 = normalize(vec3(-0.75, -0.35, 0.55));
  float diff1 = max(0.0, dot(N, L1));
  float diff2 = max(0.0, dot(N, L2));
  vec3 H1 = normalize(L1 + V);
  float spec = pow(max(0.0, dot(N, H1)), 36.0);
  float wire = edgeFactor(v_bary, 1.35);

  vec3 col = vec3(0.0);
  float alpha = 1.0;

  if (u_matMode == 0) {
    // 0: Liquid Chrome Iridescent
    vec3 R = reflect(-V, N);
    float envBand = 0.5 + 0.5 * sin(R.y * 5.5 + R.x * 3.2 + u_phase);
    float envBand2 = 0.5 + 0.5 * cos(R.z * 4.5 - R.y * 4.0 - u_phase);
    vec3 chrome = mix(u_c2, mix(u_c0, u_c1, envBand), 0.35 + 0.65 * envBand2);
    col = chrome * (0.45 + 0.65 * diff1 + 0.35 * diff2) + vec3(1.0) * spec * 1.15 + u_c0 * fresnel * 0.85;
  } else if (u_matMode == 1) {
    // 1: Neon VJ Wireframe
    float thickWire = edgeFactor(v_bary, 1.85);
    vec3 neon = mix(u_c0, u_c1, 0.5 + 0.5 * sin(v_worldPos.y * 3.0 + u_phase));
    col = u_c2 * (0.28 + 0.25 * diff1) + neon * (thickWire * (1.35 + u_audioBands.y * 0.8) + fresnel * 0.55);
    alpha = clamp(0.28 + thickWire * 0.95 + fresnel * 0.45, 0.0, 1.0);
  } else if (u_matMode == 2) {
    // 2: Hologram Scanline Fresnel
    float scan = 0.55 + 0.45 * sin(v_worldPos.y * 42.0 - u_phase * 4.0);
    float grid = edgeFactor(v_bary, 0.95) * 0.55;
    vec3 holo = mix(u_c1, u_c0, fresnel);
    col = holo * (fresnel * 1.45 + grid + 0.22 * diff1) * scan + vec3(1.0) * spec * 0.45;
    alpha = clamp((0.22 + fresnel * 0.88 + grid * 0.6) * (0.75 + 0.25 * scan), 0.0, 1.0);
  } else if (u_matMode == 3) {
    // 3: Crystal Prism Faceted Dispersion
    vec3 prism = vec3(
      0.5 + 0.5 * sin(N.x * 4.2 + u_phase),
      0.5 + 0.5 * sin(N.y * 4.2 + u_phase + 2.094),
      0.5 + 0.5 * sin(N.z * 4.2 + u_phase + 4.188)
    );
    col = mix(u_c0, u_c1, N.y * 0.5 + 0.5) * (0.35 + 0.75 * diff1) + prism * (0.42 + fresnel * 0.75) + vec3(1.0) * pow(spec, 0.7) * 1.25;
    alpha = clamp(0.82 + fresnel * 0.18 + spec * 0.3, 0.0, 1.0);
  } else if (u_matMode == 4) {
    // 4: Obsidian & Metallic Gold Rim
    float specGold = pow(max(0.0, dot(N, H1)), 22.0);
    col = u_c2 * (0.35 + 0.45 * diff1) + u_c0 * (fresnel * 1.35 + diff2 * 0.45) + mix(u_c0, vec3(1.0, 0.92, 0.72), 0.5) * specGold * 1.4;
  } else {
    // 5: Audio-Reactive Emissive Plasma
    float p = sin(v_worldPos.x * 5.0 + u_phase * 2.0) * cos(v_worldPos.y * 5.0 - u_phase) + sin(v_worldPos.z * 5.0 + u_phase);
    float e = 0.5 + 0.5 * sin(p * 2.5 + u_audioBands.y * 4.0);
    col = mix(u_c2, mix(u_c0, u_c1, e), 0.45 + 0.55 * e) * (0.75 + u_audioBands.y * 0.75) + vec3(1.0) * fresnel * 0.55;
  }

  if (u_wireOverlay > 0.01 && u_matMode != 1) {
    col = mix(col, mix(u_c1, vec3(1.0), 0.35) * 1.25, wire * clamp(u_wireOverlay, 0.0, 1.0));
  }

  outColor = vec4(clamp(col, 0.0, 1.0), alpha);
}`;

function hexToRgbNorm(hex, fallback = [0.74, 0.67, 0.91]) {
    const s = String(hex || '').replace('#', '').trim();
    if (s.length !== 6) return fallback;
    const n = parseInt(s, 16);
    if (!Number.isFinite(n)) return fallback;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function mat4Perspective(fovRad, aspect, near, far) {
    const f = 1.0 / Math.tan(fovRad * 0.5);
    const nf = 1.0 / (near - far);
    return [
        f / aspect, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (far + near) * nf, -1,
        0, 0, 2 * far * near * nf, 0,
    ];
}

function mat4EulerXYZ(rx, ry, rz) {
    const cx = Math.cos(rx); const sx = Math.sin(rx);
    const cy = Math.cos(ry); const sy = Math.sin(ry);
    const cz = Math.cos(rz); const sz = Math.sin(rz);
    const mx = [1, 0, 0, 0, 0, cx, sx, 0, 0, -sx, cx, 0, 0, 0, 0, 1];
    const my = [cy, 0, -sy, 0, 0, 1, 0, 0, sy, 0, cy, 0, 0, 0, 0, 1];
    const mz = [cz, sz, 0, 0, -sz, cz, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    return mat4Multiply(mz, mat4Multiply(my, mx));
}

export function createModel3DRenderer() {
    let canvas = null;
    let gl = null;
    let prog = null;
    let locs = null;
    const gpuBuffers = new WeakMap();

    const ensureContext = (w, h) => {
        if (!canvas) {
            if (typeof OffscreenCanvas !== 'undefined') {
                canvas = new OffscreenCanvas(w, h);
            } else if (typeof document !== 'undefined') {
                canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
            } else {
                return false;
            }
            gl = canvas.getContext('webgl2', {
                alpha: true,
                depth: true,
                antialias: true,
                premultipliedAlpha: false,
                preserveDrawingBuffer: true,
            });
            if (!gl) return false;

            const compile = (type, src) => {
                const sh = gl.createShader(type);
                gl.shaderSource(sh, src);
                gl.compileShader(sh);
                if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
                    throw new Error(gl.getShaderInfoLog(sh) || 'Model3D shader error');
                }
                return sh;
            };
            const vs = compile(gl.VERTEX_SHADER, M3D_VERT);
            const fs = compile(gl.FRAGMENT_SHADER, M3D_FRAG);
            prog = gl.createProgram();
            gl.attachShader(prog, vs);
            gl.attachShader(prog, fs);
            gl.linkProgram(prog);
            gl.deleteShader(vs);
            gl.deleteShader(fs);

            locs = {
                u_mvp: gl.getUniformLocation(prog, 'u_mvp'),
                u_normMat: gl.getUniformLocation(prog, 'u_normMat'),
                u_phase: gl.getUniformLocation(prog, 'u_phase'),
                u_audioDeform: gl.getUniformLocation(prog, 'u_audioDeform'),
                u_audioBands: gl.getUniformLocation(prog, 'u_audioBands'),
                u_matMode: gl.getUniformLocation(prog, 'u_matMode'),
                u_wireOverlay: gl.getUniformLocation(prog, 'u_wireOverlay'),
                u_c0: gl.getUniformLocation(prog, 'u_c0'),
                u_c1: gl.getUniformLocation(prog, 'u_c1'),
                u_c2: gl.getUniformLocation(prog, 'u_c2'),
            };
        }
        if (canvas.width !== w) canvas.width = w;
        if (canvas.height !== h) canvas.height = h;
        return Boolean(gl && prog);
    };

    const ensureMeshVao = (mesh) => {
        if (!mesh || !mesh.vertexCount) return null;
        if (gpuBuffers.has(mesh)) return gpuBuffers.get(mesh);
        const vao = gl.createVertexArray();
        const vbo = gl.createBuffer();
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferData(gl.ARRAY_BUFFER, mesh.interleaved, gl.STATIC_DRAW);
        const stride = 9 * 4;
        gl.enableVertexAttribArray(0);
        gl.vertexAttribPointer(0, 3, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(1);
        gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 3 * 4);
        gl.enableVertexAttribArray(2);
        gl.vertexAttribPointer(2, 3, gl.FLOAT, false, stride, 6 * 4);
        gl.bindVertexArray(null);
        const entry = { vao, vbo, count: mesh.vertexCount };
        gpuBuffers.set(mesh, entry);
        return entry;
    };

    return {
        renderLayer(layer, t, loop, audioBands, stageW = 960, stageH = 540, customMesh = null) {
            const aspect = Math.max(0.2, stageW / Math.max(1, stageH));
            const targetH = Math.max(180, Math.min(900, Math.round(stageH * 0.75)));
            const targetW = Math.max(180, Math.min(1600, Math.round(targetH * aspect)));
            if (!ensureContext(targetW, targetH)) return null;

            const mesh = (customMesh && customMesh.vertexCount > 0)
                ? customMesh
                : buildProceduralMesh(layer.model3dPrimitive || 'torusKnot');
            const gpuMesh = ensureMeshVao(mesh);
            if (!gpuMesh) return null;

            const safeLoop = Math.max(0.5, Number(loop) || 12);
            const phase = (2 * Math.PI * t) / safeLoop;

            // Integer revolutions per loop when spin != 0 so loops stitch seamlessly!
            const spinTurns = (s) => {
                const v = Number(s || 0);
                if (Math.abs(v) < 0.02) return 0;
                const sign = v < 0 ? -1 : 1;
                const turns = Math.max(1, Math.round(Math.abs(v) * (safeLoop / 8)));
                return sign * turns * phase;
            };

            const rx = ((Number(layer.model3dRotX ?? 18) * Math.PI) / 180) + spinTurns(layer.model3dSpinX ?? 0);
            const ry = ((Number(layer.model3dRotY ?? 28) * Math.PI) / 180) + spinTurns(layer.model3dSpinY ?? 1.0);
            const rz = ((Number(layer.model3dRotZ ?? 0) * Math.PI) / 180) + spinTurns(layer.model3dSpinZ ?? 0);

            const rotMat = mat4EulerXYZ(rx, ry, rz);
            const camDist = Math.max(1.5, Math.min(6.0, Number(layer.model3dCameraDist ?? 2.85)));
            const modelView = [...rotMat];
            modelView[14] -= camDist;

            const fovDeg = Math.max(20, Math.min(95, Number(layer.model3dFov ?? 44)));
            const proj = mat4Perspective((fovDeg * Math.PI) / 180, targetW / targetH, 0.1, 25.0);
            const mvp = mat4Multiply(proj, modelView);
            const normMat = [
                rotMat[0], rotMat[1], rotMat[2],
                rotMat[4], rotMat[5], rotMat[6],
                rotMat[8], rotMat[9], rotMat[10],
            ];

            const colors = layer.colors || [];
            const c0 = hexToRgbNorm(colors[0], [0.74, 0.67, 0.91]);
            const c1 = hexToRgbNorm(colors[1], [0.22, 0.74, 0.98]);
            const c2 = hexToRgbNorm(colors[2], [0.07, 0.04, 0.15]);

            gl.viewport(0, 0, targetW, targetH);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.enable(gl.DEPTH_TEST);
            gl.depthFunc(gl.LEQUAL);
            const matIdx = getModel3DMaterialIndex(layer.model3dMaterial);
            if (matIdx === 1 || matIdx === 2) {
                gl.enable(gl.BLEND);
                gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
                gl.depthMask(true);
            } else {
                gl.disable(gl.BLEND);
                gl.depthMask(true);
            }

            gl.useProgram(prog);
            gl.uniformMatrix4fv(locs.u_mvp, false, new Float32Array(mvp));
            gl.uniformMatrix3fv(locs.u_normMat, false, new Float32Array(normMat));
            gl.uniform1f(locs.u_phase, phase);
            gl.uniform1f(locs.u_audioDeform, Number(layer.model3dAudioDeform ?? 0.35));
            gl.uniform4f(
                locs.u_audioBands,
                Number(audioBands?.sub || 0),
                Number(audioBands?.bass || 0),
                Number(audioBands?.mids || 0),
                Number(audioBands?.highs || 0),
            );
            gl.uniform1i(locs.u_matMode, matIdx);
            gl.uniform1f(locs.u_wireOverlay, Number(layer.model3dWireOverlay ?? 0));
            gl.uniform3f(locs.u_c0, c0[0], c0[1], c0[2]);
            gl.uniform3f(locs.u_c1, c1[0], c1[1], c1[2]);
            gl.uniform3f(locs.u_c2, c2[0], c2[1], c2[2]);

            gl.bindVertexArray(gpuMesh.vao);
            gl.drawArrays(gl.TRIANGLES, 0, gpuMesh.count);
            gl.bindVertexArray(null);

            return canvas;
        },

        dispose() {
            if (gl && prog) {
                gl.deleteProgram(prog);
            }
            prog = null;
            gl = null;
            canvas = null;
        },
    };
}
