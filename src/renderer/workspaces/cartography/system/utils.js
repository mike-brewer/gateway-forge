import { ID } from "../../../utils/helpers";


/** Default system data for a fresh entity */
export const defaultSystemData = () => ({
    center: {
        label: "Star",
        renderFormat: "sphere",
        color: "#ffcc00",
        size: 3,
        entityId: null,
        modelFilePath: null,
        textureFilePath: null,
        hasAtmosphere: false,
        atmosphereColor: "#88ccff",
        atmosphereOpacity: 0.15,
    },
    lighting: {
        ambientIntensity: 0.3,
        pointIntensity: 5,
        pointDistance: 1500,
        pointDecay: 0.1,
    },
    orbitals: [],
    showOrbitPaths: true,
    showLabels: true,
});

export const defaultLighting = () => ({
    ambientIntensity: 0.3,
    pointIntensity: 5,
    pointDistance: 1500,
    pointDecay: 0.1,
});


/** Create a new orbital with defaults */
export const createOrbital = (overrides = {}) => ({
    id: `orb-${ID()}`,
    label: "New Orbital",
    renderFormat: "sphere",
    color: "#5588dd",
    size: 0.8,
    entityId: null,
    modelFilePath: null,
    textureFilePath: null,
    orbitRadius: Math.round(10 + Math.random() * 20),
    orbitTilt: 0,
    orbitYaw: 0,
    orbitRoll: 0,
    step: 0,
    showOrbitPath: true,
    showLabel: true,
    eccentricity: 0,
    orbitalPeriod: null,
    hasRing: false,
    ringColor: "#aa8866",
    ringInnerRadius: 1.4,
    ringOuterRadius: 2.2,
    ringTilt: 15,
    hasAtmosphere: false,
    atmosphereColor: "#88ccff",
    atmosphereOpacity: 0.15,
    orbitals: [],
    ...overrides,
});


/** Number of steps that make one full revolution for a given orbit radius */
export const orbitSteps = (radius, orbitalPeriod) =>
    orbitalPeriod != null && orbitalPeriod > 0 ? orbitalPeriod : radius * 2;


/** Position on XZ plane for an (optionally elliptical) orbit.
 *  Eccentricity 0 = circle, up to ~0.99 for highly elliptical.
 *  The centre body sits at one focus of the ellipse. */
export const orbitalPosition = (orbital) => {
    const a = orbital.orbitRadius ?? 10;
    const e = Math.min(Math.max(orbital.eccentricity ?? 0, 0), 0.99);
    const steps = orbitSteps(a, orbital.orbitalPeriod);
    const step = orbital.step ?? 0;
    const offsetRad = (orbital.orbitOffset ?? 0) * Math.PI / 180;
    const meanAnomaly = (steps > 0 ? (step / steps) * Math.PI * 2 : 0) + offsetRad;

    // Solve Kepler's equation  M = E - e·sin(E)  via Newton iteration
    let E = meanAnomaly;
    for (let i = 0; i < 8; i++) {
        E = E - (E - e * Math.sin(E) - meanAnomaly) / (1 - e * Math.cos(E));
    }

    // True anomaly
    const nu = 2 * Math.atan2(
        Math.sqrt(1 + e) * Math.sin(E / 2),
        Math.sqrt(1 - e) * Math.cos(E / 2),
    );
    const r = a * (1 - e * e) / (1 + e * Math.cos(nu));
    return [Math.cos(nu) * r, 0, Math.sin(nu) * r];
};


/** Euler rotation [x, y, z] in radians for the orbit plane. */
export const orbitEuler = (orbital) => [
    -(orbital.orbitTilt ?? 0) * Math.PI / 180,
    (orbital.orbitYaw  ?? 0) * Math.PI / 180,
    (orbital.orbitRoll ?? 0) * Math.PI / 180,
];


/** Generate points for an elliptical orbit ring (circle when e = 0). */
export const ellipsePoints = (a, eccentricity = 0, segments = 128) => {
    const e = Math.min(Math.max(eccentricity, 0), 0.99);
    const b = a * Math.sqrt(1 - e * e);
    const cx = -a * e; // offset so the focus (star) is at origin
    const pts = [];
    for (let i = 0; i <= segments; i++) {
        const angle = (i / segments) * Math.PI * 2;
        pts.push([cx + Math.cos(angle) * a, 0, Math.sin(angle) * b]);
    }
    return pts;
};


/** Recursively find an orbital by id in a nested array */
export const findOrbitalById = (orbitals, id) => {
    for (const orb of orbitals) {
        if (orb.id === id) return orb;
        if (orb.orbitals?.length) {
            const found = findOrbitalById(orb.orbitals, id);
            if (found) return found;
        }
    }
    return null;
};


/** Recursively update an orbital by id in a nested array */
export const updateOrbitalInList = (orbitals, id, patch) =>
    orbitals.map((orb) => {
        if (orb.id === id) return { ...orb, ...patch };
        if (orb.orbitals?.length) {
            return { ...orb, orbitals: updateOrbitalInList(orb.orbitals, id, patch) };
        }
        return orb;
    });


/** Recursively remove an orbital by id from a nested array */
export const removeOrbitalFromList = (orbitals, id) =>
    orbitals
        .filter((orb) => orb.id !== id)
        .map((orb) => {
            if (orb.orbitals?.length) {
                return { ...orb, orbitals: removeOrbitalFromList(orb.orbitals, id) };
            }
            return orb;
        });


/** Recursively add a sub-orbital under a parent */
export const addSubOrbitalToList = (orbitals, parentId, newOrb) =>
    orbitals.map((orb) => {
        if (orb.id === parentId) {
            return { ...orb, orbitals: [...(orb.orbitals || []), newOrb] };
        }
        if (orb.orbitals?.length) {
            return { ...orb, orbitals: addSubOrbitalToList(orb.orbitals, parentId, newOrb) };
        }
        return orb;
    });


/** Recursively apply calendar day to orbitals that use calendar */
export const resolveCalendarSteps = (orbitals, absoluteDay) =>
    orbitals.map((orb) => {
        const resolved = orb.useCalendar ? { ...orb, step: absoluteDay } : orb;
        if (resolved.orbitals?.length) {
            return { ...resolved, orbitals: resolveCalendarSteps(resolved.orbitals, absoluteDay) };
        }
        return resolved;
    });
