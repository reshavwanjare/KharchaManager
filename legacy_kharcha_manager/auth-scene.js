/* ============================================================================
   KHARCHA MANAGER — 3D Authentication Vault Scene (Three.js Module)
   Renders realistic 3D financial objects behind the Login / Sign Up experience:
     • Brushed brass & midnight-navy embossed ₹ Medallion Coin
     • Floating obsidian-glass Kharcha Folio Card Monolith
     • Tilted orbital ledger rings & drifting warm-gold dust motes
     • Smooth damped mouse parallax & automatic pause when hidden
   ============================================================================ */

'use strict';

window.KharchaAuthScene = (function () {
  let renderer = null;
  let scene = null;
  let camera = null;
  let rootGroup = null;
  let coinGroup = null;
  let cardMesh = null;
  let ringA = null;
  let ringB = null;
  let particles = null;
  let animId = null;
  let isRunning = false;
  let containerEl = null;

  const targetMouse = { x: 0, y: 0 };
  const currentMouse = { x: 0, y: 0 };

  /**
   * Builds a high-DPI canvas texture for the embossed ₹ medallion face.
   */
  function createCoinFaceTexture() {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    // Deep midnight-to-charcoal metallic base
    const bg = ctx.createRadialGradient(size * 0.35, size * 0.3, 20, size / 2, size / 2, size * 0.55);
    bg.addColorStop(0, '#2a3352');
    bg.addColorStop(0.58, '#141a2e');
    bg.addColorStop(1, '#0c1020');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    // Outer brass ring
    ctx.strokeStyle = '#ff9157';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 224, 0, Math.PI * 2);
    ctx.stroke();

    // Fine dashed inner engraving
    ctx.save();
    ctx.strokeStyle = 'rgba(245, 238, 220, 0.55)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 10]);
    ctx.beginPath();
    ctx.arc(size / 2, size / 2, 198, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Delicate radial hairline ticks (watch-dial inspired)
    ctx.save();
    ctx.translate(size / 2, size / 2);
    for (let i = 0; i < 48; i++) {
      ctx.rotate((Math.PI * 2) / 48);
      ctx.strokeStyle = i % 4 === 0 ? 'rgba(255, 145, 87, 0.85)' : 'rgba(245, 238, 220, 0.28)';
      ctx.lineWidth = i % 4 === 0 ? 3 : 1.5;
      ctx.beginPath();
      ctx.moveTo(0, -182);
      ctx.lineTo(0, i % 4 === 0 ? -164 : -172);
      ctx.stroke();
    }
    ctx.restore();

    // Central embossed Rupee glyph
    ctx.fillStyle = '#F5EEDC';
    ctx.font = '700 225px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(255, 113, 53, 0.45)';
    ctx.shadowBlur = 24;
    ctx.fillText('₹', size / 2, size / 2 + 12);

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    return tex;
  }

  /**
   * Builds a refined obsidian card face texture for the floating monolith card.
   */
  function createCardTexture() {
    const w = 640;
    const h = 400;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, '#1e2642');
    grad.addColorStop(0.5, '#12182b');
    grad.addColorStop(1, '#1a1628');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Subtle hairline editorial border
    ctx.strokeStyle = 'rgba(245, 238, 220, 0.24)';
    ctx.lineWidth = 3;
    ctx.strokeRect(22, 22, w - 44, h - 44);

    // Gold/orange metallic EMV chip
    const chipGrad = ctx.createLinearGradient(56, 128, 134, 188);
    chipGrad.addColorStop(0, '#ffd0a6');
    chipGrad.addColorStop(0.5, '#ff864b');
    chipGrad.addColorStop(1, '#b84b1e');
    ctx.fillStyle = chipGrad;
    ctx.beginPath();
    ctx.roundRect(56, 126, 78, 58, 10);
    ctx.fill();

    // Subtle chip lines
    ctx.strokeStyle = 'rgba(16, 22, 41, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(82, 126); ctx.lineTo(82, 184);
    ctx.moveTo(108, 126); ctx.lineTo(108, 184);
    ctx.moveTo(56, 155); ctx.lineTo(134, 155);
    ctx.stroke();

    // Top right orange foil circle seal
    ctx.fillStyle = '#FF7135';
    ctx.beginPath();
    ctx.arc(w - 92, 86, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(130, 116, 232, 0.85)';
    ctx.beginPath();
    ctx.arc(w - 66, 86, 20, 0, Math.PI * 2);
    ctx.fill();

    // Typography
    ctx.fillStyle = 'rgba(245, 238, 220, 0.65)';
    ctx.font = '600 18px "JetBrains Mono", Consolas, monospace';
    ctx.fillText('KHARCHA VAULT • NO. 01', 56, 82);

    ctx.fillStyle = '#F5EEDC';
    ctx.font = '600 30px Georgia, serif';
    ctx.fillText('Every Rupee Has a Story.', 56, 272);

    ctx.fillStyle = 'rgba(245, 238, 220, 0.55)';
    ctx.font = '500 19px "JetBrains Mono", Consolas, monospace';
    ctx.fillText('••••   ••••   2026   INR', 56, 330);

    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;
    return tex;
  }

  function init(containerId) {
    containerEl = document.getElementById(containerId);
    if (!containerEl || renderer) return true;

    // Graceful fallback if Three.js CDN failed (offline) or WebGL unavailable
    if (typeof THREE === 'undefined') {
      containerEl.classList.add('fallback-active');
      return false;
    }

    try {
      const width = containerEl.clientWidth || window.innerWidth;
      const height = containerEl.clientHeight || window.innerHeight;

      scene = new THREE.Scene();
      camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
      camera.position.set(0, 0.25, 8.6);

      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' });
      renderer.setSize(width, height);
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.18;

      containerEl.innerHTML = '';
      containerEl.appendChild(renderer.domElement);

      // Studio-inspired 3-point lighting
      const ambient = new THREE.AmbientLight(0xf5eedc, 0.55);
      scene.add(ambient);

      const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.1);
      keyLight.position.set(5, 6, 7);
      scene.add(keyLight);

      const rimOrange = new THREE.PointLight(0xff7135, 3.2, 24);
      rimOrange.position.set(-4.5, -2.5, 4);
      scene.add(rimOrange);

      const rimViolet = new THREE.PointLight(0x8274e8, 2.6, 22);
      rimViolet.position.set(4.5, 3.2, -2);
      scene.add(rimViolet);

      // Main sculptural group
      rootGroup = new THREE.Group();
      scene.add(rootGroup);

      // 1. Sculpted ₹ Medallion Coin
      coinGroup = new THREE.Group();
      const faceTex = createCoinFaceTexture();
      const rimMat = new THREE.MeshStandardMaterial({
        color: 0xff8c52,
        metalness: 0.88,
        roughness: 0.24,
      });
      const faceMat = new THREE.MeshStandardMaterial({
        map: faceTex,
        metalness: 0.52,
        roughness: 0.34,
      });
      const coinGeo = new THREE.CylinderGeometry(1.48, 1.48, 0.18, 64);
      const coinMesh = new THREE.Mesh(coinGeo, [rimMat, faceMat, faceMat]);
      coinMesh.rotation.x = Math.PI / 2;
      coinGroup.add(coinMesh);

      // Outer chamfered brass torus bevel around coin
      const bevelGeo = new THREE.TorusGeometry(1.48, 0.065, 16, 64);
      const bevelMesh = new THREE.Mesh(bevelGeo, rimMat);
      coinGroup.add(bevelMesh);

      coinGroup.position.set(-0.9, 0.35, 0.3);
      rootGroup.add(coinGroup);

      // 2. Floating Obsidian Financial Card Monolith
      const cardTex = createCardTexture();
      const cardEdgeMat = new THREE.MeshStandardMaterial({
        color: 0x3b415a,
        metalness: 0.72,
        roughness: 0.3,
      });
      const cardFaceMat = new THREE.MeshStandardMaterial({
        map: cardTex,
        metalness: 0.36,
        roughness: 0.28,
      });
      const cardGeo = new THREE.BoxGeometry(2.85, 1.78, 0.075);
      cardMesh = new THREE.Mesh(cardGeo, [
        cardEdgeMat, cardEdgeMat, cardEdgeMat, cardEdgeMat, cardFaceMat, cardEdgeMat,
      ]);
      cardMesh.position.set(1.05, -0.82, -0.85);
      cardMesh.rotation.set(-0.18, -0.48, 0.12);
      rootGroup.add(cardMesh);

      // 3. Tilted Orbital Ledger Rings
      const ringGeoA = new THREE.TorusGeometry(2.55, 0.018, 16, 120);
      const ringMatA = new THREE.MeshStandardMaterial({
        color: 0xf5eedc,
        metalness: 0.8,
        roughness: 0.25,
        transparent: true,
        opacity: 0.45,
      });
      ringA = new THREE.Mesh(ringGeoA, ringMatA);
      ringA.rotation.set(1.12, 0.35, 0.2);
      rootGroup.add(ringA);

      const ringGeoB = new THREE.TorusGeometry(3.15, 0.012, 16, 120);
      const ringMatB = new THREE.MeshStandardMaterial({
        color: 0x8274e8,
        metalness: 0.7,
        roughness: 0.35,
        transparent: true,
        opacity: 0.36,
      });
      ringB = new THREE.Mesh(ringGeoB, ringMatB);
      ringB.rotation.set(0.75, -0.6, 0.5);
      rootGroup.add(ringB);

      // 4. Drifting Golden Micro-Particles
      const count = 90;
      const pos = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 11;
        pos[i * 3 + 1] = (Math.random() - 0.5) * 7.5;
        pos[i * 3 + 2] = (Math.random() - 0.5) * 6;
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pMat = new THREE.PointsMaterial({
        color: 0xffb386,
        size: 0.048,
        transparent: true,
        opacity: 0.72,
      });
      particles = new THREE.Points(pGeo, pMat);
      scene.add(particles);

      window.addEventListener('resize', handleResize);
      window.addEventListener('mousemove', handleMouseMove);
      return true;
    } catch (err) {
      console.warn('Three.js Auth Scene unavailable, using CSS fallback:', err);
      containerEl.classList.add('fallback-active');
      return false;
    }
  }

  function handleResize() {
    if (!renderer || !camera || !containerEl) return;
    const width = containerEl.clientWidth || window.innerWidth;
    const height = containerEl.clientHeight || window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height);
  }

  function handleMouseMove(e) {
    if (!isRunning) return;
    targetMouse.x = (e.clientX / window.innerWidth - 0.5) * 2;
    targetMouse.y = (e.clientY / window.innerHeight - 0.5) * 2;
  }

  function animate(now) {
    if (!isRunning || !renderer) return;
    const t = now * 0.001;

    // Smooth mouse damping
    currentMouse.x += (targetMouse.x - currentMouse.x) * 0.045;
    currentMouse.y += (targetMouse.y - currentMouse.y) * 0.045;

    // Responsive sculptural placement so the 3D showcase sits cleanly in open space
    // below the left headline on desktop (never behind text!) and above the card on mobile.
    const isWide = window.innerWidth > 1024;
    rootGroup.position.x = isWide ? -2.05 : 0;
    rootGroup.position.y = isWide ? -1.18 : 1.75;
    const scale = isWide ? 0.78 : 0.62;
    rootGroup.scale.setScalar(scale);

    // Subtle organic float & rotation
    rootGroup.rotation.y = currentMouse.x * 0.2;
    rootGroup.rotation.x = currentMouse.y * 0.12;

    coinGroup.rotation.y = Math.sin(t * 0.55) * 0.36 + t * 0.2;
    coinGroup.position.y = 0.28 + Math.sin(t * 1.1) * 0.14;

    cardMesh.rotation.y = -0.42 + Math.cos(t * 0.45) * 0.12;
    cardMesh.position.y = -0.78 + Math.cos(t * 0.92) * 0.12;

    ringA.rotation.z = t * 0.09;
    ringB.rotation.z = -t * 0.06;
    particles.rotation.y = t * 0.025;

    renderer.render(scene, camera);
    animId = requestAnimationFrame(animate);
  }

  function start(containerId = 'authThreeCanvas') {
    if (!renderer) {
      init(containerId);
    }
    if (isRunning || !renderer) return;
    isRunning = true;
    handleResize();
    animId = requestAnimationFrame(animate);
  }

  function stop() {
    isRunning = false;
    if (animId) {
      cancelAnimationFrame(animId);
      animId = null;
    }
  }

  return { start, stop };
})();
