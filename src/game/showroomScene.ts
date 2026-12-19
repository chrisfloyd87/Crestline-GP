import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { WatercraftConfig } from '../types';
import { buildWatercraftRig, type WatercraftRig } from './watercraftMesh';

/**
 * Interactive 3D Marina Showroom viewer for the Garage customization screen.
 * Supports smooth pointer drag rotation, gentle water bobbing, and instant live livery rebuilds.
 */
export class WatercraftShowroom {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private isSoftwareGl: boolean;
  private craftRig: WatercraftRig | null = null;
  private craftHolder = new THREE.Group();
  private waterMesh: THREE.Mesh;
  private frameId = 0;
  private disposed = false;

  private orbitYaw = 0.65;
  private targetOrbitYaw = 0.65;
  private orbitPitch = 0.28;
  private targetOrbitPitch = 0.28;
  private dragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private elapsed = 0;
  private lastTime = performance.now();

  constructor(container: HTMLElement, initialConfig: WatercraftConfig) {
    this.container = container;
    this.isSoftwareGl = (() => {
      try {
        const gl = document.createElement('canvas').getContext('webgl2');
        if (!gl) return true;
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param));
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
      } catch {
        return true;
      }
    })();

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 420;
    this.renderer.setSize(width, height);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0c1b29);
    this.scene.fog = new THREE.FogExp2(0x0c1b29, 0.045);

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 120);

    // Three-point marine studio lighting (Warm key + cool sky fill + cyan rim)
    const keyLight = new THREE.DirectionalLight(0xfff1d6, 2.3);
    keyLight.position.set(6, 9, 5);
    keyLight.castShadow = !this.isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -4;
    keyLight.shadow.camera.right = 4;
    keyLight.shadow.camera.top = 4;
    keyLight.shadow.camera.bottom = -4;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
    this.scene.add(keyLight);

    const hemiLight = new THREE.HemisphereLight(0x88d4f5, 0x0a2538, 1.0);
    this.scene.add(hemiLight);

    const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
    rimLight.position.set(-6, 4, -5);
    this.scene.add(rimLight);

    // Reflective marina water slip
    const waterGeo = new THREE.PlaneGeometry(40, 40, 28, 28);
    waterGeo.rotateX(-Math.PI / 2);
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: 0x0a4a63,
      roughness: 0.14,
      metalness: 0.25,
      clearcoat: 0.8,
      clearcoatRoughness: 0.1,
    });
    this.waterMesh = new THREE.Mesh(waterGeo, waterMat);
    this.waterMesh.receiveShadow = true;
    this.scene.add(this.waterMesh);

    // Subtle floating dock bumper ring framing the slip
    const dockRingGeo = new THREE.TorusGeometry(2.7, 0.06, 8, 48);
    dockRingGeo.rotateX(Math.PI / 2);
    const dockRingMat = new THREE.MeshStandardMaterial({
      color: 0x1e3a52,
      roughness: 0.65,
      metalness: 0.3,
    });
    const dockRing = new THREE.Mesh(dockRingGeo, dockRingMat);
    dockRing.position.y = 0.04;
    this.scene.add(dockRing);

    this.scene.add(this.craftHolder);
    this.updateCraft(initialConfig);

    // Pointer interaction for smooth 360 inspection
    const dom = this.renderer.domElement;
    dom.style.cursor = 'grab';
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('resize', this.onResize);

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
    this.tick();
  }

  public updateCraft(config: WatercraftConfig): void {
    if (this.craftRig) {
      this.craftHolder.remove(this.craftRig.root);
      this.craftRig.dispose();
    }
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.craftRig = buildWatercraftRig(config, maxAniso, false);
    this.craftHolder.add(this.craftRig.root);
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.dragging = true;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.renderer.domElement.style.cursor = 'grabbing';
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.dragging) return;
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
    this.targetOrbitYaw -= dx * 0.008;
    this.targetOrbitPitch = THREE.MathUtils.clamp(this.targetOrbitPitch + dy * 0.005, 0.1, 0.85);
  };

  private onPointerUp = (): void => {
    this.dragging = false;
    this.renderer.domElement.style.cursor = 'grab';
  };

  private onResize = (): void => {
    if (this.disposed) return;
    const w = this.container.clientWidth || 640;
    const h = this.container.clientHeight || 420;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    this.elapsed += dt;

    if (!this.dragging) {
      this.targetOrbitYaw += dt * 0.22;
    }
    this.orbitYaw = THREE.MathUtils.damp(this.orbitYaw, this.targetOrbitYaw, 6, dt);
    this.orbitPitch = THREE.MathUtils.damp(this.orbitPitch, this.targetOrbitPitch, 6, dt);

    // Gentle floating buoyancy bobbing in the marina slip
    this.craftHolder.position.y = Math.sin(this.elapsed * 1.9) * 0.055 + 0.04;
    this.craftHolder.rotation.z = Math.sin(this.elapsed * 1.4) * 0.035;
    this.craftHolder.rotation.x = Math.cos(this.elapsed * 1.1) * 0.025;

    const dist = 5.4;
    this.camera.position.set(
      Math.sin(this.orbitYaw) * Math.cos(this.orbitPitch) * dist,
      Math.sin(this.orbitPitch) * dist + 0.55,
      Math.cos(this.orbitYaw) * Math.cos(this.orbitPitch) * dist
    );
    this.camera.lookAt(0, 0.55, 0);

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('resize', this.onResize);
    this.craftRig?.dispose();
    this.craftRig = null;

    this.scene.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.geometry?.dispose();
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const m of mats) {
          if (!m) continue;
          const std = m as THREE.MeshStandardMaterial;
          std.map?.dispose();
          std.emissiveMap?.dispose();
          std.normalMap?.dispose();
          std.roughnessMap?.dispose();
          std.metalnessMap?.dispose();
          std.alphaMap?.dispose();
          m.dispose();
        }
      }
    });
    this.scene.environment?.dispose();
    this.scene.environment = null;

    this.renderer.dispose();
    try {
      this.renderer.forceContextLoss();
    } catch {
      // Ignore if context is already lost
    }
    if (dom.parentElement) dom.parentElement.removeChild(dom);
  }
}
