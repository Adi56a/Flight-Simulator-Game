import * as THREE from 'three';
import { AircraftId, PaintSkin } from '../config/aircraft';

export interface BuiltAircraft {
  group: THREE.Group;
  primaryMat: THREE.MeshStandardMaterial;
  secondaryMat: THREE.MeshStandardMaterial;
  accentMat: THREE.MeshStandardMaterial;
  propeller?: THREE.Group;
  afterburner?: THREE.Mesh;
  leftAileron?: THREE.Object3D;
  rightAileron?: THREE.Object3D;
  elevator?: THREE.Object3D;
  rudder?: THREE.Object3D;
  wingtipLeft: THREE.Vector3;
  wingtipRight: THREE.Vector3;
  exhaustPos: THREE.Vector3;
  cockpitCameraOffset: THREE.Vector3;
  cockpitFrame: THREE.Group;
  applySkin: (skin: PaintSkin) => void;
  updateVisuals: (
    dt: number,
    throttle: number,
    boosting: boolean,
    pitch: number,
    roll: number,
    yaw: number,
    inCockpit: boolean
  ) => void;
}

function createCockpitInterior(accentColor: string): THREE.Group {
  const g = new THREE.Group();
  const dashMat = new THREE.MeshStandardMaterial({
    color: '#0b1220',
    roughness: 0.78,
    metalness: 0.22,
    envMapIntensity: 0.25,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: accentColor,
    roughness: 0.35,
    metalness: 0.5,
  });
  const glassMat = new THREE.MeshBasicMaterial({
    color: '#22d3ee',
    transparent: true,
    opacity: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  // Low-profile dark instrument glareshield so upper 78% of windshield stays panoramic
  const dash = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.16, 0.42), dashMat);
  dash.position.set(0, -0.46, -0.82);
  const topLip = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.025, 0.45), trimMat);
  topLip.position.set(0, -0.37, -0.82);

  // Slim side canopy struts pushed to outer periphery
  const bowL = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.92, 6), dashMat);
  bowL.position.set(-0.74, -0.02, -0.68);
  bowL.rotation.set(0.28, 0, -0.22);
  const bowR = bowL.clone();
  bowR.position.x = 0.74;
  bowR.rotation.z = 0.22;

  // Crisp holographic HUD combiner glass
  const hudGlass = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26), glassMat);
  hudGlass.position.set(0, -0.14, -0.84);
  hudGlass.rotation.x = -0.18;

  // Recessed MFD instrument strip
  const screenMat = new THREE.MeshBasicMaterial({ color: '#0284c7' });
  const amberMat = new THREE.MeshBasicMaterial({ color: '#d97706' });
  const mfdL = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.09), screenMat);
  mfdL.position.set(-0.36, -0.45, -0.6);
  const mfdC = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.09), amberMat);
  mfdC.position.set(0, -0.45, -0.6);
  const mfdR = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.09), screenMat);
  mfdR.position.set(0.36, -0.45, -0.6);

  g.add(dash, topLip, bowL, bowR, hudGlass, mfdL, mfdC, mfdR);
  g.visible = false;
  return g;
}

function createExtrudedWing(span: number, rootChord: number, tipChord: number, sweepZ: number, thickness: number, mirror: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -rootChord * 0.5);
  shape.lineTo(span * mirror, -tipChord * 0.5 + sweepZ);
  shape.lineTo(span * mirror, tipChord * 0.5 + sweepZ);
  shape.lineTo(0, rootChord * 0.5);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: thickness * 0.35,
    bevelSize: 0.08,
    bevelSegments: 2,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, thickness * 0.5, 0);
  return geo;
}

export function buildAircraftMesh(id: AircraftId, skin: PaintSkin): BuiltAircraft {
  const group = new THREE.Group();

  const primaryMat = new THREE.MeshStandardMaterial({
    color: skin.primary,
    metalness: skin.metalness,
    roughness: skin.roughness,
  });
  const secondaryMat = new THREE.MeshStandardMaterial({
    color: skin.secondary,
    metalness: Math.min(0.85, skin.metalness + 0.18),
    roughness: Math.max(0.18, skin.roughness + 0.18),
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: skin.accent,
    metalness: 0.42,
    roughness: 0.25,
    emissive: new THREE.Color(skin.accent),
    emissiveIntensity: 0.14,
  });
  const canopyMat = new THREE.MeshPhysicalMaterial({
    color: '#0e243d',
    metalness: 0.2,
    roughness: 0.1,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
  });
  const darkMetalMat = new THREE.MeshStandardMaterial({
    color: '#1f2937',
    metalness: 0.65,
    roughness: 0.38,
  });

  const navRed = new THREE.MeshBasicMaterial({ color: '#ef4444' });
  const navGreen = new THREE.MeshBasicMaterial({ color: '#22c55e' });

  let propeller: THREE.Group | undefined;
  let afterburner: THREE.Mesh | undefined;
  let leftAileron: THREE.Object3D | undefined;
  let rightAileron: THREE.Object3D | undefined;
  let elevator: THREE.Object3D | undefined;
  let rudder: THREE.Object3D | undefined;
  const wingtipLeft = new THREE.Vector3(-5.2, 0.2, 0);
  const wingtipRight = new THREE.Vector3(5.2, 0.2, 0);
  const exhaustPos = new THREE.Vector3(0, 0, 3.8);
  const cockpitCameraOffset = new THREE.Vector3(0, 0.72, -0.35);

  if (id === 'prop') {
    // === SKYLARK S-2 (High-wing coastal bush prop) ===
    // 1. Sculpted Lathe fuselage
    const fusePts = [
      new THREE.Vector2(0.02, -3.5),
      new THREE.Vector2(0.45, -3.25),
      new THREE.Vector2(0.68, -2.1),
      new THREE.Vector2(0.76, -0.4),
      new THREE.Vector2(0.64, 1.1),
      new THREE.Vector2(0.32, 2.9),
      new THREE.Vector2(0.14, 3.8),
    ];
    const fuseGeo = new THREE.LatheGeometry(fusePts, 12);
    fuseGeo.rotateX(Math.PI / 2);
    const fuselage = new THREE.Mesh(fuseGeo, primaryMat);
    fuselage.castShadow = true;
    group.add(fuselage);

    // 2. Engine cowling nose & accent stripe
    const cowl = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.65, 1.05, 12), secondaryMat);
    cowl.rotation.x = Math.PI / 2;
    cowl.position.z = -2.8;
    group.add(cowl);

    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.16, 4.1), accentMat);
    stripe.position.set(0, 0.02, 0.1);
    group.add(stripe);

    // 3. Wraparound dark cockpit windshield
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.26, 0.68, 1.75), canopyMat);
    canopy.position.set(0, 0.58, -0.65);
    group.add(canopy);

    // 4. High wings + wing struts
    const wingGeo = new THREE.BoxGeometry(10.6, 0.18, 1.65);
    const wings = new THREE.Mesh(wingGeo, primaryMat);
    wings.position.set(0, 0.94, -0.55);
    wings.castShadow = true;
    group.add(wings);

    const wingTipBandL = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.2, 1.68), accentMat);
    wingTipBandL.position.set(-4.85, 0.94, -0.55);
    const wingTipBandR = wingTipBandL.clone();
    wingTipBandR.position.x = 4.85;
    group.add(wingTipBandL, wingTipBandR);

    // Wing struts
    const strutGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.7, 6);
    const strutL = new THREE.Mesh(strutGeo, secondaryMat);
    strutL.position.set(-1.9, 0.28, -0.45);
    strutL.rotation.z = -0.95;
    const strutR = strutL.clone();
    strutR.position.x = 1.9;
    strutR.rotation.z = 0.95;
    group.add(strutL, strutR);

    // 5. Articulated Ailerons
    const ailGeo = new THREE.BoxGeometry(2.1, 0.1, 0.34);
    leftAileron = new THREE.Mesh(ailGeo, secondaryMat);
    leftAileron.position.set(-3.4, 0.94, 0.42);
    rightAileron = new THREE.Mesh(ailGeo, secondaryMat);
    rightAileron.position.set(3.4, 0.94, 0.42);
    group.add(leftAileron, rightAileron);

    // 6. Empennage (Horizontal Stabilizer + Elevator + Vertical Fin + Rudder)
    const hStab = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.12, 0.85), primaryMat);
    hStab.position.set(0, 0.25, 3.35);
    elevator = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.1, 0.34), accentMat);
    elevator.position.set(0, 0.25, 3.92);

    const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.55, 1.1), primaryMat);
    vFin.position.set(0, 0.92, 3.25);
    rudder = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.45, 0.42), accentMat);
    rudder.position.set(0, 0.92, 3.98);
    group.add(hStab, elevator, vFin, rudder);

    // 7. Landing gear legs & tires
    const gearBar = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.18), darkMetalMat);
    gearBar.position.set(0, -0.92, -0.95);
    const wheelGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.22, 10);
    wheelGeo.rotateZ(Math.PI / 2);
    const wheelL = new THREE.Mesh(wheelGeo, darkMetalMat);
    wheelL.position.set(-1.25, -1.05, -0.95);
    const wheelR = wheelL.clone();
    wheelR.position.x = 1.25;
    group.add(gearBar, wheelL, wheelR);

    // 8. 3-blade Spinning Propeller + Spinner
    propeller = new THREE.Group();
    propeller.position.set(0, 0, -3.52);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.55, 10), accentMat);
    spinner.rotation.x = -Math.PI / 2;
    propeller.add(spinner);
    const bladeGeo = new THREE.BoxGeometry(0.14, 1.1, 0.04);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(bladeGeo, darkMetalMat);
      const a = (i / 3) * Math.PI * 2;
      blade.position.set(Math.sin(a) * 0.55, Math.cos(a) * 0.55, 0.05);
      blade.rotation.z = -a;
      propeller.add(blade);
    }
    const blurDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.12, 16),
      new THREE.MeshBasicMaterial({ color: '#e2e8f0', transparent: true, opacity: 0.16, side: THREE.DoubleSide })
    );
    blurDisc.position.z = 0.06;
    propeller.add(blurDisc);
    group.add(propeller);

    // Nav lights
    const navL = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), navRed);
    navL.position.set(-5.32, 0.94, -0.6);
    const navR = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), navGreen);
    navR.position.set(5.32, 0.94, -0.6);
    group.add(navL, navR);

    wingtipLeft.set(-5.3, 0.94, -0.2);
    wingtipRight.set(5.3, 0.94, -0.2);
    exhaustPos.set(0, -0.35, -1.8);
    // Sit just forward of the high wing leading edge for an unobstructed panoramic cockpit view
    cockpitCameraOffset.set(0, 0.72, -1.55);
  } else if (id === 'stunt') {
    // === VIPER EDGE 540 (Aerobatic Stunt Plane) ===
    const fusePts = [
      new THREE.Vector2(0.02, -3.7),
      new THREE.Vector2(0.42, -3.3),
      new THREE.Vector2(0.62, -1.8),
      new THREE.Vector2(0.6, -0.1),
      new THREE.Vector2(0.45, 1.6),
      new THREE.Vector2(0.18, 3.6),
      new THREE.Vector2(0.08, 4.1),
    ];
    const fuseGeo = new THREE.LatheGeometry(fusePts, 14);
    fuseGeo.rotateX(Math.PI / 2);
    const fuselage = new THREE.Mesh(fuseGeo, primaryMat);
    fuselage.castShadow = true;
    group.add(fuselage);

    // Sleek racing canopy bubble
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), canopyMat);
    canopy.scale.set(0.92, 0.72, 2.25);
    canopy.position.set(0, 0.44, 0.15);
    group.add(canopy);

    // Tapered extruded mid-wings + wingtip fences
    const wingL = new THREE.Mesh(createExtrudedWing(4.7, 1.8, 0.95, 0.15, 0.16, -1), primaryMat);
    wingL.position.set(0, -0.02, -0.55);
    wingL.castShadow = true;
    const wingR = new THREE.Mesh(createExtrudedWing(4.7, 1.8, 0.95, 0.15, 0.16, 1), primaryMat);
    wingR.position.set(0, -0.02, -0.55);
    wingR.castShadow = true;
    group.add(wingL, wingR);

    const stripeL = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.22, 0.35), accentMat);
    stripeL.position.set(-2.5, 0.05, -0.65);
    const stripeR = stripeL.clone();
    stripeR.position.x = 2.5;
    group.add(stripeL, stripeR);

    // Wingtip aerobatic spades/fences
    const fenceGeo = new THREE.BoxGeometry(0.12, 0.52, 1.1);
    const fenceL = new THREE.Mesh(fenceGeo, accentMat);
    fenceL.position.set(-4.72, 0.08, -0.4);
    const fenceR = fenceL.clone();
    fenceR.position.x = 4.72;
    group.add(fenceL, fenceR);

    // Oversized aerobatic control surfaces
    const ailGeo = new THREE.BoxGeometry(2.6, 0.1, 0.42);
    leftAileron = new THREE.Mesh(ailGeo, secondaryMat);
    leftAileron.position.set(-2.9, 0.02, 0.38);
    rightAileron = new THREE.Mesh(ailGeo, secondaryMat);
    rightAileron.position.set(2.9, 0.02, 0.38);
    group.add(leftAileron, rightAileron);

    const hStab = new THREE.Mesh(new THREE.BoxGeometry(3.3, 0.11, 0.8), secondaryMat);
    hStab.position.set(0, 0.1, 3.45);
    elevator = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.1, 0.45), accentMat);
    elevator.position.set(0, 0.1, 4.05);

    const vFin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.7, 1.0), primaryMat);
    vFin.position.set(0, 0.88, 3.35);
    rudder = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.65, 0.56), accentMat);
    rudder.position.set(0, 0.88, 4.1);
    group.add(hStab, elevator, vFin, rudder);

    // Spatted aerodynamic landing gear
    const spatGeo = new THREE.SphereGeometry(0.28, 10, 8);
    spatGeo.scale(0.65, 0.72, 2.2);
    const spatL = new THREE.Mesh(spatGeo, secondaryMat);
    spatL.position.set(-1.1, -0.82, -1.1);
    const spatR = spatL.clone();
    spatR.position.x = 1.1;
    const gearStrut = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.1, 0.24), darkMetalMat);
    gearStrut.position.set(0, -0.64, -1.1);
    group.add(spatL, spatR, gearStrut);

    // Propeller
    propeller = new THREE.Group();
    propeller.position.set(0, 0, -3.72);
    const spinner = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.65, 12), accentMat);
    spinner.rotation.x = -Math.PI / 2;
    propeller.add(spinner);
    const bladeGeo = new THREE.BoxGeometry(0.16, 1.25, 0.04);
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(bladeGeo, darkMetalMat);
      const a = (i / 3) * Math.PI * 2;
      blade.position.set(Math.sin(a) * 0.6, Math.cos(a) * 0.6, 0.08);
      blade.rotation.z = -a;
      propeller.add(blade);
    }
    const blurDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.22, 16),
      new THREE.MeshBasicMaterial({ color: '#f8fafc', transparent: true, opacity: 0.15, side: THREE.DoubleSide })
    );
    blurDisc.position.z = 0.09;
    propeller.add(blurDisc);
    group.add(propeller);

    const navL = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 6), navRed);
    navL.position.set(-4.78, 0.22, -0.45);
    const navR = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 6), navGreen);
    navR.position.set(4.78, 0.22, -0.45);
    group.add(navL, navR);

    wingtipLeft.set(-4.75, 0.08, -0.3);
    wingtipRight.set(4.75, 0.08, -0.3);
    exhaustPos.set(0, -0.25, 0.8);
    cockpitCameraOffset.set(0, 0.78, -0.78);
  } else {
    // === VALKYRIE X-9 (Swept-Wing Interceptor Jet) ===
    const fusePts = [
      new THREE.Vector2(0.01, -5.2),
      new THREE.Vector2(0.28, -4.1),
      new THREE.Vector2(0.58, -2.5),
      new THREE.Vector2(0.74, -0.5),
      new THREE.Vector2(0.76, 1.8),
      new THREE.Vector2(0.58, 3.8),
      new THREE.Vector2(0.42, 4.35),
    ];
    const fuseGeo = new THREE.LatheGeometry(fusePts, 14);
    fuseGeo.rotateX(Math.PI / 2);
    const fuselage = new THREE.Mesh(fuseGeo, primaryMat);
    fuselage.scale.set(1.15, 0.82, 1);
    fuselage.castShadow = true;
    group.add(fuselage);

    // Side air intakes (chined angular pods)
    const intakeGeo = new THREE.BoxGeometry(0.58, 0.56, 3.2);
    const intakeL = new THREE.Mesh(intakeGeo, secondaryMat);
    intakeL.position.set(-0.92, -0.05, -0.25);
    const intakeR = intakeL.clone();
    intakeR.position.x = 0.92;
    group.add(intakeL, intakeR);

    // Fighter bubble canopy
    const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.56, 14, 10), canopyMat);
    canopy.scale.set(0.92, 0.66, 2.85);
    canopy.position.set(0, 0.52, -1.35);
    group.add(canopy);

    // Swept delta main wings
    const wingL = new THREE.Mesh(createExtrudedWing(5.2, 3.2, 0.95, 2.05, 0.14, -1), primaryMat);
    wingL.position.set(-0.55, -0.04, 0.35);
    wingL.castShadow = true;
    const wingR = new THREE.Mesh(createExtrudedWing(5.2, 3.2, 0.95, 2.05, 0.14, 1), primaryMat);
    wingR.position.set(0.55, -0.04, 0.35);
    wingR.castShadow = true;
    group.add(wingL, wingR);

    // Accent leading-edge trim strips
    const trimL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 2.1), accentMat);
    trimL.position.set(-5.65, 0.02, 2.15);
    const trimR = trimL.clone();
    trimR.position.x = 5.65;
    group.add(trimL, trimR);

    // Control surfaces
    const ailGeo = new THREE.BoxGeometry(2.1, 0.09, 0.36);
    leftAileron = new THREE.Mesh(ailGeo, accentMat);
    leftAileron.position.set(-3.4, -0.02, 2.1);
    rightAileron = new THREE.Mesh(ailGeo, accentMat);
    rightAileron.position.set(3.4, -0.02, 2.1);
    group.add(leftAileron, rightAileron);

    // Twin canted vertical stabilizers
    const finGeo = new THREE.BoxGeometry(0.12, 1.65, 1.55);
    const finL = new THREE.Mesh(finGeo, secondaryMat);
    finL.position.set(-0.98, 0.85, 3.35);
    finL.rotation.z = 0.28;
    const finR = new THREE.Mesh(finGeo, secondaryMat);
    finR.position.set(0.98, 0.85, 3.35);
    finR.rotation.z = -0.28;

    rudder = new THREE.Group();
    const rudL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.45, 0.45), accentMat);
    rudL.position.set(-1.12, 0.85, 4.25);
    rudL.rotation.z = 0.28;
    const rudR = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.45, 0.45), accentMat);
    rudR.position.set(1.12, 0.85, 4.25);
    rudR.rotation.z = -0.28;
    rudder.add(rudL, rudR);

    // Horizontal stabilators
    elevator = new THREE.Group();
    elevator.position.set(0, 0.02, 3.75);
    const stabL = new THREE.Mesh(createExtrudedWing(2.1, 1.15, 0.48, 0.55, 0.1, -1), secondaryMat);
    const stabR = new THREE.Mesh(createExtrudedWing(2.1, 1.15, 0.48, 0.55, 0.1, 1), secondaryMat);
    elevator.add(stabL, stabR);
    group.add(finL, finR, rudder, elevator);

    // Afterburner nozzle + glowing plasma cone
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.38, 0.65, 12), darkMetalMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, 0, 4.45);
    group.add(nozzle);

    const abGeo = new THREE.ConeGeometry(0.36, 2.4, 12);
    abGeo.rotateX(Math.PI / 2);
    abGeo.translate(0, 0, 1.2);
    const abMat = new THREE.MeshBasicMaterial({
      color: '#38bdf8',
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    afterburner = new THREE.Mesh(abGeo, abMat);
    afterburner.position.set(0, 0, 4.65);
    group.add(afterburner);

    const navL = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), navRed);
    navL.position.set(-5.72, 0.02, 2.2);
    const navR = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), navGreen);
    navR.position.set(5.72, 0.02, 2.2);
    group.add(navL, navR);

    wingtipLeft.set(-5.7, 0.02, 2.4);
    wingtipRight.set(5.7, 0.02, 2.4);
    exhaustPos.set(0, 0, 4.9);
    cockpitCameraOffset.set(0, 0.76, -2.05);
  }

  const cockpitFrame = createCockpitInterior(skin.accent);
  cockpitFrame.position.copy(cockpitCameraOffset);
  group.add(cockpitFrame);

  const applySkin = (newSkin: PaintSkin) => {
    primaryMat.color.set(newSkin.primary);
    primaryMat.metalness = newSkin.metalness;
    primaryMat.roughness = newSkin.roughness;
    secondaryMat.color.set(newSkin.secondary);
    accentMat.color.set(newSkin.accent);
    accentMat.emissive.set(newSkin.accent);
  };

  const updateVisuals = (
    dt: number,
    throttle: number,
    boosting: boolean,
    pitch: number,
    roll: number,
    yaw: number,
    inCockpit: boolean
  ) => {
    if (propeller) {
      propeller.rotation.z += dt * (22 + throttle * 38 + (boosting ? 24 : 0));
    }
    if (afterburner) {
      const mat = afterburner.material as THREE.MeshBasicMaterial;
      const len = 0.25 + throttle * 0.95 + (boosting ? 1.35 : 0);
      afterburner.scale.set(boosting ? 1.25 : 0.9, boosting ? 1.25 : 0.9, len + Math.sin(performance.now() * 0.04) * 0.14);
      mat.color.set(boosting ? '#fbbf24' : '#38bdf8');
      mat.opacity = 0.25 + throttle * 0.5 + (boosting ? 0.25 : 0);
    }
    if (leftAileron && rightAileron) {
      leftAileron.rotation.x = roll * 0.45;
      rightAileron.rotation.x = -roll * 0.45;
    }
    if (elevator) {
      elevator.rotation.x = -pitch * 0.42;
    }
    if (rudder) {
      rudder.rotation.y = yaw * 0.35;
    }
    cockpitFrame.visible = inCockpit;
  };

  return {
    group,
    primaryMat,
    secondaryMat,
    accentMat,
    propeller,
    afterburner,
    leftAileron,
    rightAileron,
    elevator,
    rudder,
    wingtipLeft,
    wingtipRight,
    exhaustPos,
    cockpitCameraOffset,
    cockpitFrame,
    applySkin,
    updateVisuals,
  };
}

/**
 * Translucent cyan hologram clone for Ghost Race mode.
 */
export function buildGhostAircraftMesh(id: AircraftId): THREE.Group {
  const built = buildAircraftMesh(id, {
    id: 'ghost',
    name: 'Ghost',
    primary: '#38bdf8',
    secondary: '#0ea5e9',
    accent: '#67e8f9',
    metalness: 0.2,
    roughness: 0.2,
    cost: 0,
    unlockLevel: 1,
  });

  const ghostMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.38,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  built.group.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const m = obj as THREE.Mesh;
      m.material = ghostMat;
      m.castShadow = false;
    }
  });
  built.cockpitFrame.visible = false;
  return built.group;
}

/**
 * Distinct twin-boom amber UAV for Target Chase mission.
 */
export function buildTargetDroneMesh(): THREE.Group {
  const g = new THREE.Group();
  const hullMat = new THREE.MeshStandardMaterial({ color: '#1e293b', roughness: 0.4, metalness: 0.6 });
  const glowMat = new THREE.MeshBasicMaterial({ color: '#f59e0b' });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.65, 3.6, 6, 10), hullMat);
  body.rotation.x = Math.PI / 2;
  const wing = new THREE.Mesh(new THREE.BoxGeometry(9.2, 0.16, 1.35), hullMat);
  const boomL = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.2, 6), hullMat);
  boomL.rotation.x = Math.PI / 2;
  boomL.position.set(-1.6, 0.05, 1.8);
  const boomR = boomL.clone();
  boomR.position.x = 1.6;
  const tail = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.7), glowMat);
  tail.position.set(0, 0.45, 3.6);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.55, 8, 8), glowMat);
  beacon.position.set(0, 0.65, -0.5);

  // Target lock ring around drone for high visibility
  const lockRing = new THREE.Mesh(
    new THREE.TorusGeometry(6.5, 0.25, 8, 28),
    new THREE.MeshBasicMaterial({ color: '#fbbf24', transparent: true, opacity: 0.7 })
  );
  g.add(body, wing, boomL, boomR, tail, beacon, lockRing);
  return g;
}
