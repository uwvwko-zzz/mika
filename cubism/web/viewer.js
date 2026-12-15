(async function () {
  'use strict';

  const stage = document.getElementById('stage');
  const status = document.getElementById('status');
  const button = id => document.getElementById(id);
  const selection = document.body.dataset.model || new URLSearchParams(location.search).get('model');
  const headOnly = selection === 'head';
  const upperBody = selection === 'upper';
  const winged = selection === 'winged';
  if (winged && new URLSearchParams(location.search).get('desktopPet') === '1') {
    document.body.dataset.desktopPet = '';
  }
  const showLimbs = winged;
  const nativeGaze = winged && new URLSearchParams(location.search).get('nativeGaze') === '1';
  const url = nativeGaze ? '../native-gaze/Mika_Gaze_Mouth_Arc_Switch.model3.json' : headOnly ? '../head-mouth-review/Mika_Head_Mouth_Rig.model3.json'
    : upperBody ? '../upper-bodice-review/Mika_Upper_Bodice_Rig.model3.json'
      : winged ? '../wing-root-motion/Mika_Wings_Clean_Torso.model3.json'
        : '../original-head-hair/Mika_HeadOnlyHair.model3.json';
  const active = headOnly ? 'head' : upperBody ? 'upper' : winged ? 'winged' : 'full';
  const currentLink = document.querySelector('#models [data-model="' + active + '"]');
  const currentLabel = document.createElement('span');
  currentLabel.textContent = currentLink.textContent;
  currentLabel.setAttribute('aria-current', 'page');
  currentLink.replaceWith(currentLabel);
  if (upperBody) document.querySelector('h1').textContent = 'Mika · 上半身';
  if (headOnly) document.querySelector('h1').textContent = 'Mika · 头部动作';

  try {
    if (location.protocol === 'file:') throw new Error('请通过项目本地服务打开此页面。');
    const app = new PIXI.Application({
      backgroundAlpha: 0,
      resolution: Math.min(devicePixelRatio, 2),
      autoDensity: true,
      antialias: true,
    });
    stage.append(app.view);
    const [model, settings] = await Promise.all([
      PIXI.live2d.Live2DModel.from(url, { autoInteract: false }),
      fetch(url).then(response => {
        if (!response.ok) throw new Error('无法读取模型设置');
        return response.json();
      }),
    ]);
    const picker = button('expression');
    settings.FileReferences.Expressions.forEach(({ Name }, index) => picker.add(new Option(Name, index)));
    picker.addEventListener('change', async () => {
      if (!await model.expression(Number(picker.value))) status.textContent = '表情加载失败，请重试。';
    });
    picker.disabled = false;
    const character = new PIXI.Container();
    character.addChild(model);
    app.stage.addChild(character);
    const limbs = new PIXI.Container();
    const desktop = document.body.hasAttribute('data-desktop-pet');
    const legs = [];
    // The front lace and the long back skirt share ArtMeshTopwear. Trace
    // the front edge only, in model coordinates, leaving the lining behind.
    function fitUnderSkirt(texture, stockings) {
      const canvas = document.createElement('canvas');
      canvas.width = texture.width;
      canvas.height = texture.height;
      const ctx = canvas.getContext('2d');
      const edge = new Path2D('M350 840 L374 824 Q395 836 400 830 L392 819 ' +
        'Q401 819 408 825 Q421 830 436 825 L429 832 Q440 838 453 836 ' +
        'L443 825 Q456 831 471 828 Q481 831 483 824 Q493 831 511 824 ' +
        'L511 832 Q519 836 538 829 L538 821 Q550 828 563 824 ' +
        'L557 828 Q567 835 586 831 L610 840');
      const mask = new Path2D(edge);
      mask.lineTo(610,canvas.height);
      mask.lineTo(350,canvas.height);
      mask.closePath();
      ctx.clip(mask);
      const source = stockings ? texture.baseTexture.resource.source : texture;
      if (stockings) {
        // Extend the opaque fabric under the lace, past the old cut edge.
        ctx.drawImage(source,0,838,canvas.width,1,0,812,canvas.width,26);
        ctx.drawImage(source,0,838,canvas.width,canvas.height-838,0,838,canvas.width,canvas.height-838);
      } else {
        ctx.drawImage(source,0,0);
      }
      ctx.globalCompositeOperation = 'source-atop';
      ctx.strokeStyle = 'rgba(74,40,94,.34)';
      ctx.shadowColor = 'rgba(75,36,94,.65)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      ctx.lineWidth = 3;
      ctx.stroke(edge);
      return PIXI.Texture.from(canvas);
    }
    // Model-space cross sections [height, outer edge, inner edge] for the
    // screen-left leg. Mirror about x=482 for the other side.
    function buildLegBase(texture, side) {
      const canvas = document.createElement('canvas');
      canvas.width = texture.width;
      canvas.height = texture.height;
      const ctx = canvas.getContext('2d');
      const shoeY = 1340;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, canvas.width, shoeY);
      ctx.clip();
      if (side > 0) ctx.setTransform(-1, 0, 0, 1, 964, 0);
      const sections = [[808,374,470],[850,378,467],[910,385,463],
        [955,393,461],[1010,399,461],[1035,398,461],[1050,398,458],
        [1090,392,450],[1130,387,448],[1180,384,446],[1240,391,441],
        [1300,398,438],[1340,403,437],[1350,404,437]];
      const path = new Path2D();
      path.moveTo(374,808);
      function contour(rows, edge) {
        for (let i = 0; i < rows.length - 1; i++) {
          const a = rows[i], b = rows[i+1];
          path.quadraticCurveTo(a[edge], a[0], (a[edge]+b[edge])/2, (a[0]+b[0])/2);
        }
        const end = rows[rows.length-1];
        path.lineTo(end[edge], end[0]);
      }
      contour(sections,1);
      path.lineTo(437,1350);
      contour([...sections].reverse(),2);
      path.lineTo(374,808);
      path.closePath();
      ctx.fillStyle = '#fce8e4';
      ctx.fill(path);
      ctx.save();
      ctx.clip(path);
      // Follow the taper of the calf with soft edge shading.
      for (let i=1; i<sections.length; i++) {
        const [y0,l,r] = sections[i-1], [y1,L,R] = sections[i];
        for (let y=y0; y<y1; y++) {
          const f = (y-y0)/(y1-y0);
          const g = ctx.createLinearGradient(l+(L-l)*f,0,r+(R-r)*f,0);
          // Match the fitted arms' midtone and soft, narrow edge shadows.
          g.addColorStop(0,'#e1babb');
          g.addColorStop(.08,'#f7dbd8');
          g.addColorStop(.23,'#fce8e4');
          g.addColorStop(.42,'#fdece8');
          g.addColorStop(.77,'#fceae6');
          g.addColorStop(.93,'#f9dedb');
          g.addColorStop(1,'#e9babb');
          ctx.fillStyle = g;
          ctx.fillRect(370,y,105,1);
        }
      }
      const shadow = ctx.createLinearGradient(0,824,0,1340);
      for (const [at,alpha] of [[0,.26],[.06,.09],[.17,0],[.35,0],[.42,.06],[.5,0],[1,0]]) {
        shadow.addColorStop(at,'rgba(179,109,121,'+alpha+')');
      }
      ctx.fillStyle = shadow;
      ctx.fillRect(370,808,105,532);
      const ankle = ctx.createLinearGradient(0,1260,0,shoeY);
      ankle.addColorStop(0,'rgba(243,231,232,0)');
      ankle.addColorStop(1,'#f3e4e5');
      ctx.fillStyle = ankle;
      ctx.fillRect(370,1260,105,80);
      ctx.restore();
      ctx.strokeStyle = '#905e72';
      ctx.lineWidth = 1.6;
      ctx.stroke(path);
      ctx.restore();
      // Reuse the original footwear region at its exact model coordinates.
      const h = canvas.height - shoeY;
      ctx.drawImage(texture.baseTexture.resource.source,0,shoeY,canvas.width,h,0,shoeY,canvas.width,h);
      return canvas;
    }
    function updateStockings() {
      const visible = document.body.dataset.stockings !== 'false';
      for (const leg of legs) {
        if (!visible && !leg.base) leg.base = fitUnderSkirt(buildLegBase(leg.source, leg.side), false);
      }
      for (const leg of legs) {
        // Both textures share UVs. Keep the live mesh and its spring state.
        leg.mesh.shader.texture = visible ? leg.original : leg.base;
      }
    }
    function makeLeg(texture, side) {
      const source = texture;
      texture = fitUnderSkirt(source, true);
      // Full-canvas artwork. Pin the stocking tops and bend below the skirt.
      const mesh = new PIXI.SimplePlane(texture, 2, 65);
      const buffer = mesh.geometry.getBuffer('aVertexPosition');
      const rest = buffer.data.slice();
      legs.push({ side, buffer, rest, mesh, source, original: texture,
        offset: 0, speed: 0, thighOffset: 0, thighSpeed: 0 });
      return mesh;
    }
    function moveLegs(t, dt, held, flight, lean, sleep) {
      const phase = t * 1.45;
      for (const leg of legs) {
        const { side, buffer, rest } = leg;
        const shift = (1 - sleep) * (1 - held) * Math.sin(phase + side * 0.22);
        const follow = -32 * lean + 12 * held * Math.sin(t * 5);
        const spread = 12 * Math.max(0, side * shift) ** 2 +
          held * (14 + 8 * Math.sin(t * 6 + side)) + 16 * flight;
        const target = 9 * shift + follow + side * spread;
        // The thigh leads the slower foot spring. Limit knee travel on fast drags.
        const kneeTarget = 18 * Math.tanh(target / 32);
        leg.thighSpeed += (196 * (kneeTarget - leg.thighOffset) - 24 * leg.thighSpeed) * dt;
        leg.thighOffset += leg.thighSpeed * dt;
        leg.speed += (64 * (target - leg.offset) - 11 * leg.speed) * dt;
        leg.offset += leg.speed * dt;
        const lift = Math.max(0, side * leg.offset) * 0.32;
        for (let i = 0; i < rest.length; i += 2) {
          const y = rest[i + 1];
          // Row 33 stays fixed just below the lace. Blend through the knee.
          if (y <= 846) continue;
          const thigh = clamp((y - 846) / 204, 0, 1);
          const shin = clamp((y - 1020) / 440, 0, 1);
          buffer.data[i] = rest[i] + leg.thighOffset * thigh * (1 - shin) + leg.offset * shin;
          buffer.data[i + 1] = y - lift * smooth(shin);
        }
        buffer.update();
      }
    }
    const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
    const smooth = value => value * value * (3 - 2 * value);
    const hands = [];
    function makeHand(texture, side) {
      // Crop only the mesh UVs. Mirror the rig coordinates, keeping each original drawing.
      const frame = new PIXI.Rectangle(side < 0 ? 160 : 698, side < 0 ? 614 : 616, 104, 140);
      const mesh = new PIXI.SimplePlane(new PIXI.Texture(texture.baseTexture, frame), 27, 36);
      mesh.position.set(frame.x, frame.y);
      const buffer = mesh.geometry.getBuffer('aVertexPosition');
      const weights = [];
      const wrist = side < 0 ? 70 : 34;
      for (let i = 0; i < buffer.data.length; i += 2) {
        const dx = (buffer.data[i] - wrist) * -side;
        const dy = buffer.data[i+1] - 48;
        const bend = smooth(clamp((dy + 14 - dx * .38) / 32, 0, 1));
        const finger = smooth(clamp((dy - 28) / 54, 0, 1));
        const thumb = smooth(clamp((dx + 36) / 16, 0, 1)) *
          smooth(clamp((dy - 22) / 32, 0, 1)) * (1 - smooth(clamp((dy - 62) / 18, 0, 1)));
        weights.push({ dx, dy, bend, finger, thumb });
      }
      hands.push({ side, buffer, weights, wrist, angle: 0, velocity: 0, curl: 0 });
      return mesh;
    }
    function moveHands(t, dt, held, flight, lean, sleep, petting) {
      for (const hand of hands) {
        const { side, buffer, weights, wrist } = hand;
        const idle = (1 - sleep) * (1 - held);
        const wave = Math.sin(t * 1.85 + side * .55);
        const target = .09 * idle * wave + .09 * sleep - .17 * flight +
          .12 * petting + held * (.12 + .09 * Math.sin(t * 5 + side)) - .32 * side * lean;
        hand.velocity += (105 * (clamp(target, -.4, .4) - hand.angle) - 12 * hand.velocity) * dt;
        hand.angle += hand.velocity * dt;
        const grip = idle * .42 * Math.sin(t * 2.35 + side) + .65 * held +
          .38 * petting + .3 * sleep - .5 * flight - hand.velocity * .12;
        hand.curl += (clamp(grip, -.8, 1) - hand.curl) * (1 - Math.exp(-8 * dt));
        const c = Math.cos(hand.angle), s = Math.sin(hand.angle);
        let i = 0;
        for (const { dx, dy, bend, finger, thumb } of weights) {
          const x = dx - (dx + 37) * .2 * finger * hand.curl - 2 * thumb * hand.curl;
          const y = dy - (finger * 5 + thumb * 2) * hand.curl;
          buffer.data[i++] = wrist - side * (x + bend * ((c - 1) * x - s * y));
          buffer.data[i++] = 48 + y + bend * (s * x + (c - 1) * y);
        }
        buffer.update();
      }
    }
    const fullHeight = 1640;
    if (showLimbs) {
      const names = ['Arm_R', 'Arm_L', 'Leg_R', 'Leg_L'];
      const textures = await Promise.all(names.map(name =>
        PIXI.Texture.fromURL('../limb-parts/' + name + '_Fitted.png?v=2')));
      textures.forEach((texture, i) => {
        const rig = names[i].startsWith('Leg_') ? makeLeg : makeHand;
        limbs.addChild(desktop && PIXI.SimplePlane
          ? rig(texture, names[i].endsWith('_R') ? -1 : 1) : new PIXI.Sprite(texture));
      });
      app.stage.addChild(limbs);
      if (legs.length) {
        document.addEventListener('mika-stockings', updateStockings);
        updateStockings();
      }
    }

    const internal = model.internalModel;
    const core = internal.coreModel;
    const parameter = id => core.getParameterIndex(id);
    const channels = {
      x: parameter('ParamAngleX'), y: parameter('ParamAngleY'), z: parameter('ParamAngleZ'),
      body: parameter('ParamBodyAngleX'), leftEye: parameter('ParamEyeLOpen'),
      rightEye: parameter('ParamEyeROpen'), mouth: parameter('ParamMouthOpenY'),
      pupilX: parameter('ParamEyeBallX'), pupilY: parameter('ParamEyeBallY'),
    };
    const write = (channel, value) => core.setParameterValueByIndex(channels[channel], value);

    // The iris is painted into the eyelash texture. Warp only the inside of
    // each visible eye, with zero displacement at the eyelid and eye corners.
    const drawables = core._model.drawables;
    const canvasInfo = core._model.canvasinfo;
    const gazeEyes = winged && !nativeGaze ? ['ArtMeshEyewhiteL', 'ArtMeshEyewhiteR']
      .map(id => drawables.ids.indexOf(id)) : [];
    const gazeFilter = gazeEyes.length === 2 && gazeEyes.every(index => index >= 0)
      ? new PIXI.Filter(undefined, `
        varying vec2 vTextureCoord;
        uniform sampler2D uSampler;
        uniform highp vec4 inputSize;
        uniform highp vec4 outputFrame;
        uniform vec4 leftEye;
        uniform vec4 rightEye;
        uniform vec2 gaze;

        vec2 irisOffset(vec2 pixel, vec4 eye) {
          vec2 delta = (pixel - eye.xy) / max(eye.zw, vec2(0.1));
          float weight = 1.0 - smoothstep(0.22, 1.0, length(delta));
          return gaze * eye.zw * weight;
        }

        void main() {
          vec2 pixel = vTextureCoord * inputSize.xy + outputFrame.xy;
          vec2 offset = irisOffset(pixel, leftEye) + irisOffset(pixel, rightEye);
          gl_FragColor = texture2D(uSampler, vTextureCoord - offset * inputSize.zw);
        }
      `, {
        leftEye: new Float32Array(4), rightEye: new Float32Array(4),
        gaze: new Float32Array(2),
      }) : null;
    if (gazeFilter) {
      gazeFilter.resolution = app.renderer.resolution;
      character.filters = [gazeFilter];
      const apply = gazeFilter.apply.bind(gazeFilter);
      gazeFilter.apply = (manager, input, output, clearMode) => {
        const transform = model.worldTransform;
        const { PixelsPerUnit, CanvasOriginX, CanvasOriginY } = canvasInfo;
        gazeEyes.forEach((index, side) => {
          const vertices = drawables.vertexPositions[index];
          let left = Infinity, right = -Infinity, bottom = Infinity, top = -Infinity;
          for (let i = 0; i < vertices.length; i += 2) {
            left = Math.min(left, vertices[i]);
            right = Math.max(right, vertices[i]);
            bottom = Math.min(bottom, vertices[i + 1]);
            top = Math.max(top, vertices[i + 1]);
          }
          const eye = side === 0 ? gazeFilter.uniforms.leftEye : gazeFilter.uniforms.rightEye;
          eye[0] = transform.tx + (CanvasOriginX + (left + right) * PixelsPerUnit / 2) * transform.a;
          eye[1] = transform.ty + (CanvasOriginY - (bottom + top) * PixelsPerUnit / 2) * transform.d;
          eye[2] = (right - left) * PixelsPerUnit * transform.a * 0.49;
          eye[3] = (top - bottom) * PixelsPerUnit * transform.d * 0.53;
        });
        const open = Math.min(debug.values.leftEye ?? 1, debug.values.rightEye ?? 1);
        gazeFilter.uniforms.gaze[0] = gazeX * 0.52 * open;
        gazeFilter.uniforms.gaze[1] = gazeY * 0.32 * open;
        apply(manager, input, output, clearMode);
      };
    }

    let nx = 0, ny = 0, x = 0, y = 0;
    let gazeX = 0, gazeY = 0;
    let blinkAt = -10, talkAt = -10, windAt = -10, nextBlink = 2;
    let closeUp = false;
    let fabricAt = -10;
    let turnAt = -10, gazeAt = -10, breathAt = 0;
    const sequence = [['blink', 0], ['turn', 0.7], ['gaze', 3.5], ['talk', 6.3],
                      ['wind', 9.5], ['fabric', 12.7], ['breath', 15.6]];
    let sequenceAt = -Infinity;
    let nextAction = sequence.length;
    const started = performance.now();
    const now = () => (performance.now() - started) / 1000;
    let dragTarget = 0;
    let dragSampleAt = -Infinity;
    let dragLean = 0;
    let dragVelocity = 0;
    let dragFrameAt = now();
    if (document.body.hasAttribute('data-desktop-pet')) {
      document.addEventListener('mika-drag-motion', event => {
        if (!Number.isFinite(event.detail.delta)) return;
        dragTarget = clamp(event.detail.delta / 18, -1, 1);
        dragSampleAt = now();
      });
    }
    const triggerBlink = () => { blinkAt = now(); };

    function layout() {
      const width = stage.clientWidth, height = stage.clientHeight;
      if (!width || !height) return;
      app.renderer.resize(width, height);
      const scale = Math.min(width / internal.originalWidth, height / (showLimbs ? fullHeight : internal.originalHeight)) * 0.96;
      model.scale.set(scale * (closeUp ? ((headOnly || upperBody) ? 1.6 : 3.25) : 1));
      model.x = (width - model.width) / 2;
      model.y = closeUp ? height * 0.48 - model.height * (headOnly ? 0.24 : upperBody ? 0.22 : 0.115) : (height - (showLimbs ? fullHeight * scale : model.height)) / 2;
      limbs.position.copyFrom(model.position);
      limbs.scale.copyFrom(model.scale);
    }
    new ResizeObserver(layout).observe(stage);
    layout();

    stage.addEventListener('pointermove', event => {
      const bounds = stage.getBoundingClientRect();
      nx = clamp((event.clientX - bounds.left) / bounds.width * 2 - 1, -1, 1);
      ny = clamp((event.clientY - bounds.top) / bounds.height * 2 - 1, -1, 1);
    });
    stage.addEventListener('pointerleave', () => { nx = ny = 0; });
    button('blink').addEventListener('click', triggerBlink);
    button('talk').addEventListener('click', () => { talkAt = now(); });
    button('wind').addEventListener('click', () => { windAt = now(); });
    button('fabric')?.addEventListener('click', () => { fabricAt = now(); });
    button('turn')?.addEventListener('click', () => { turnAt = now(); });
    button('gaze')?.addEventListener('click', () => { gazeAt = now(); });
    button('breath')?.addEventListener('click', () => { breathAt = now(); });
    button('all')?.addEventListener('click', () => {
      blinkAt = talkAt = turnAt = gazeAt = windAt = fabricAt = -10;
      nextAction = 0;
      sequenceAt = now();
    });
    button('view').addEventListener('click', () => {
      closeUp = !closeUp;
      button('view').textContent = closeUp ? (headOnly ? '整个头部' : upperBody ? '查看上半身' : '全身') : '脸部特写';
      layout();
    });
    window.addEventListener('keydown', event => {
      if (event.code !== 'Space' || event.repeat || event.target.closest('button, a, select')) return;
      event.preventDefault();
      triggerBlink();
    });

    const debug = { revision: 0, values: {} };
    let lastInteraction = now();
    let lastActivity = lastInteraction;
    let fpsLimit = 0;
    document.addEventListener('mika-active', () => {
      if (sleep > 0) interact();
      lastActivity = now();
    });
    let nextIdle = lastInteraction + 10;
    let lastIdle = '';
    let reaction = '';
    let reactionAt = -10;
    let wakeAt = -10;
    let sleep = 0;
    let wakeDepth = 0;
    let expressionTimer;
    let mood = {};
    document.addEventListener('mika-mood', event => { mood = event.detail; });
    let sleeping = false;
    function report(kind) {
      document.dispatchEvent(new CustomEvent('mika-interaction', { detail: kind }));
    }
    let dragging = false;
    let pickedUp = -10;
    let dropped = -10;
    let stroked = -10;
    let lastPoint;
    let travel = 0;
    let flap = 0;
    let nextFeather = 0;
    let nextZ = 0;

    function particle(kind, px, py) {
      const element = document.createElement('span');
      const feather = kind === 'feather';
      const heart = kind === 'heart';
      const side = px < 480 ? -1 : 1;
      const size = clamp(model.scale.x * 68, 15, 36);
      element.textContent = feather ? '' : heart ? '\u2665' : 'Z';
      Object.assign(element.style, {
        position: 'absolute', pointerEvents: 'none',
        left: clamp(model.x + px * model.scale.x, size, stage.clientWidth - size) + 'px',
        top: clamp(model.y + py * model.scale.y + app.stage.y, size * 1.5, stage.clientHeight - size) + 'px',
        font: 'bold ' + size + 'px Georgia', color: heart ? '#ff75ac' : '#9072cc',
        textShadow: '0 0 3px white, 0 1px 3px #7658a688',
      });
      if (feather) Object.assign(element.style, {
        width: size * 0.42 + 'px', height: size * 1.28 + 'px',
        borderRadius: '90% 10% 85% 15%',
        background: 'linear-gradient(105deg,#cbb9ff,white 45%,#a290cf 48%,white 53%,#e7dfff)',
        boxShadow: '0 0 4px #a58add99',
      });
      stage.appendChild(element);
      const frames = feather ? [
        { transform: 'rotate(25deg)', opacity: 0 },
        { transform: 'translate(' + side * size + 'px, 1em) rotate(-30deg)', opacity: 1 },
        { transform: 'translate(0, 3em) rotate(55deg)', opacity: 0.85 },
        { transform: 'translate(' + side * size + 'px, 5em) rotate(-15deg)', opacity: 0 },
      ] : [
        { transform: 'scale(.4)', opacity: 0 },
        { transform: 'translateY(-.4em) scale(1)', opacity: 1 },
        { transform: 'translate(.6em,-1.6em) scale(1.2)', opacity: 0 },
      ];
      const animation = element.animate(frames, { duration: feather ? 2450 : 1500 });
      animation.onfinish = () => element.remove();
    }

    function interact() {
      const t = now();
      if (sleep > 0 && t - lastInteraction >= 120) {
        wakeAt = t;
        wakeDepth = sleep;
        blinkAt = -10;
        nextBlink = t + 2;
      }
      lastInteraction = t;
      nextIdle = t + 10 + Math.random() * 8;
    }

    function react(kind) {
      reaction = kind;
      reactionAt = now();
      if (kind === 'wing') windAt = reactionAt;
      if (kind === 'hair' || kind === 'head') fabricAt = reactionAt;
      if (kind === 'face') triggerBlink();
    }

    if (desktop) {
      document.addEventListener('mika-tap', event => {
        const px = (event.detail.x * stage.clientWidth - model.x) / model.scale.x;
        const py = (event.detail.y * stage.clientHeight - model.y - app.stage.y) / model.scale.y;
        interact();
        if (now() - wakeAt < 0.6) return;
        const distance = Math.abs(px - 486);
        if (py < 138) react('head');
        else if (py < 252 && distance < 83) react('face');
        else if (py >= 275 && py <= 375 && distance < 61) react('bow');
        else if (py > 260 && py < 820 && distance > 210) react('wing');
        else react(Math.random() < 0.5 ? 'hair' : 'wing');
        report(reaction);
      });
      stage.style.position = 'relative';
      // Renderer-driven window drag. Pointer deltas are reported to the main
      // process which moves the BrowserWindow via setPosition. No global
      // mouse hook and no -webkit-app-region:drag are used, so the system
      // cursor stays responsive and the animation follows in real time.
      let pointerId = null;
      let dragX = 0, dragY = 0;
      let travelled = 0;
      const finishDrag = () => {
        if (pointerId === null) return;
        try { stage.releasePointerCapture(pointerId); } catch {}
        pointerId = null;
        window.mikaDrag?.move(0, 0, 'end');
        document.dispatchEvent(new CustomEvent('mika-drag-motion', {
          detail: { delta: dragX, moving: false },
        }));
        if (travelled < 4) {
          const bounds = stage.getBoundingClientRect();
          document.dispatchEvent(new CustomEvent('mika-tap', {
            detail: {
              x: (dragScreenX - bounds.left) / bounds.width,
              y: (dragScreenY - bounds.top) / bounds.height,
            },
          }));
        }
      };
      let dragScreenX = 0, dragScreenY = 0;
      stage.addEventListener('pointerdown', event => {
        if (event.button !== 0 || pointerId !== null) return;
        pointerId = event.pointerId;
        dragScreenX = event.screenX;
        dragScreenY = event.screenY;
        dragX = dragY = 0;
        travelled = 0;
        try { stage.setPointerCapture(pointerId); } catch {}
        // Let the main process record the grab offset in DIP space before any
        // movement; from then on it positions the window from the absolute
        // cursor point (see bindDrag), which is safe across DPI boundaries.
        window.mikaDrag?.move(0, 0, 'start');
        event.preventDefault();
      });
      stage.addEventListener('pointermove', event => {
        if (event.pointerId !== pointerId || event.isTrusted === false) return;
        // Use absolute screen coordinates, not event.movementX. movementX is
        // distorted while the window itself is being moved (the element shifts
        // under the cursor), which fed back as reverse/large jumps. screenX is
        // stable and is already in the same DIP space that setPosition uses.
        const dx = event.screenX - dragScreenX;
        const dy = event.screenY - dragScreenY;
        dragScreenX = event.screenX;
        dragScreenY = event.screenY;
        if (dx || dy) {
          dragX = dx;
          dragY = dy;
          travelled += Math.abs(dx) + Math.abs(dy);
          if (travelled >= 4) {
            window.mikaDrag?.move(dx, dy, 'move');
            document.dispatchEvent(new CustomEvent('mika-drag-motion', {
              detail: { delta: dx, moving: true },
            }));
          }
        }
        event.preventDefault();
      });
      stage.addEventListener('pointerup', finishDrag);
      stage.addEventListener('pointercancel', finishDrag);
      picker.addEventListener('change', () => clearTimeout(expressionTimer));
      document.addEventListener('mika-reply', event => {
        const { expression, action } = event.detail;
        interact();
        talkAt = now();
        react(action);
        const index = settings.FileReferences.Expressions.findIndex(item =>
          item.File.endsWith('_' + expression + '.exp3.json'));
        clearTimeout(expressionTimer);
        if (index >= 0) model.expression(index);
        expressionTimer = setTimeout(() => model.expression(Number(picker.value)), 3200);
      });
      document.addEventListener('mika-drag-motion', event => {
        const moving = event.detail.moving;
        if (moving && !dragging) {
          pickedUp = now();
          report('drag');
          stroked = -10;
          lastPoint = null;
        }
        if (!moving && dragging) {
          dropped = now();
          triggerBlink();
        }
        dragging = moving;
        interact();
      });
      document.addEventListener('click', interact, true);
      picker.addEventListener('change', interact);
      stage.addEventListener('pointermove', event => {
        if (sleep > 0 || dragging) return;
        interact();
        const t = now();
        const px = (event.clientX - model.x) / model.scale.x;
        const py = (event.clientY - model.y - app.stage.y) / model.scale.y;
        if (Math.abs(px - 480) > 130 || py < 0 || py > 150) {
          lastPoint = null;
          return;
        }
        if (!lastPoint || t - lastPoint.t > 0.35) travel = 0;
        else travel += Math.min(55, Math.abs(px - lastPoint.x));
        lastPoint = { x: px, t };
        if (travel >= 125 && t - stroked > 0.45) {
          travel = 0;
          stroked = t;
          report('stroke');
          particle('heart', px, 82);
        }
      });
    }
    internal.on('afterMotionUpdate', () => {
      const t = now();
      if (nextAction < sequence.length && t - sequenceAt >= sequence[nextAction][1]) {
        button(sequence[nextAction][0])?.click();
        nextAction++;
      }
      const turnTime = t - turnAt;
      const gazeTime = t - gazeAt;
      const turning = turnTime < 2.5;
      const looking = gazeTime < 2.5;
      const sweep = elapsed => Math.sin(elapsed * 2 * Math.PI / 2.5) * Math.sin(Math.PI * elapsed / 2.5);
      const tourRunning = t - sequenceAt < 20.4;
      if (desktop && !dragging && !tourRunning && t >= nextIdle && t - lastInteraction < 115) {
        const pool = ['glance', 'face', 'wing', 'hair'];
        if (mood.开心 >= 72 && mood.精力 > 35) pool.push('wing', 'wing');
        if (mood.好奇 > 55) pool.push('glance', 'glance');
        if (mood.害羞 > 25 || mood.精力 < 35) pool.push('head', 'head');
        const choices = pool.filter(kind => kind !== lastIdle);
        lastIdle = choices[Math.floor(Math.random() * choices.length)];
        react(lastIdle);
        nextIdle = t + 12 + Math.random() * 14;
      }
      const waking = smooth(clamp((t - wakeAt) / 0.55, 0, 1));
      sleep = desktop ? Math.max(wakeDepth * (1 - waking),
        smooth(clamp((t - Math.max(lastActivity, lastInteraction) - 120) / 2, 0, 1))) : 0;
      const progress = clamp((t - reactionAt) / 1.6, 0, 1);
      const pulse = Math.sin(Math.PI * progress) ** 2;
      const glance = reaction === 'glance' ? pulse * Math.sin(2 * Math.PI * progress) : 0;
      const followX = tourRunning ? 0 : nx * (1 - sleep) + glance;
      const followY = tourRunning ? 0 : ny * (1 - sleep);
      const demoTurn = turning ? sweep(turnTime) : 0;
      x += (((turning || looking) ? demoTurn : followX) - x) * 0.11;
      y += (((turning || looking) ? 0 : followY) - y) * 0.11;
      gazeX += ((looking ? sweep(gazeTime) : turning ? demoTurn : followX) - gazeX) * 0.27;
      gazeY += ((looking ? -0.3 * sweep(gazeTime + .3) : turning ? 0 : followY) - gazeY) * 0.27;
      if (t > nextBlink) {
        triggerBlink();
        nextBlink = t + 3 + Math.random() * 2;
      }
      const b = t - blinkAt;
      const blink = b < 0.075 ? smooth(clamp(b / 0.075, 0, 1)) :
        1 - smooth(clamp((b - 0.10) / 0.135, 0, 1));
      const talk = t - talkAt;
      const mouth = talk < 3
        ? (0.5 - 0.5 * Math.cos(talk * 23)) * (0.65 + 0.27 * Math.sin(talk * 6)) * smooth(clamp((3 - talk) / 0.30, 0, 1)) : 0;
      const wind = t - windAt;
      const sway = wind < 3 ? Math.sin(wind * 7) * Math.sin(Math.PI * wind / 3) : 0;

      const dt = clamp(t - dragFrameAt, 0, 1 / 30);
      dragFrameAt = t;
      const target = t - dragSampleAt < 0.065 ? dragTarget : 0;
      dragVelocity += (165 * (target - dragLean) - 14 * dragVelocity) * dt;
      dragLean += dragVelocity * dt;

      const values = {
        x: 10 * x + 2.5 * sway, y: -6 * y, z: -2 * x + 2.5 * sway + 7 * dragLean,
        body: 2 * x + 5 * sway - 3 * dragLean, leftEye: 1 - blink, rightEye: 1 - blink,
        mouth, pupilX: 0.96 * gazeX, pupilY: -0.78 * gazeY,
      };
      if (desktop) {
        const closed = Math.max(sleep, reaction === 'head' ? Math.min(1, pulse * 2) : 0);
        values.leftEye *= 1 - closed;
        values.rightEye *= 1 - closed;
        values.z += 8 * sleep + (reaction === 'face' ? 10 * pulse : 0);
        values.y += -9 * sleep + 5 * Math.sin(Math.PI * waking) + (reaction === 'head' ? 5 * pulse : 0);
        const petting = smooth(clamp((t - stroked) / 0.16, 0, 1)) *
          smooth(clamp((1.3 - t + stroked) / 0.6, 0, 1));
        const held = dragging ? smooth(clamp((t - pickedUp) / 0.16, 0, 1)) : 0;
        const settle = dragging ? 0 : Math.exp(-5 * (t - dropped));
        values.leftEye *= 1 - petting;
        values.rightEye *= 1 - petting;
        values.y += 6 * petting + 5 * held;
        values.z += 5 * petting + 4 * held * Math.sin(t * 10) +
          8 * settle * Math.sin(15 * (t - dropped));
        values.mouth = Math.max(values.mouth, held * (0.42 + 0.15 * Math.sin(t * 9)));
        const flight = wind < 3 ? Math.sin(Math.PI * wind / 3) : 0;
        moveLegs(t, dt, held, flight, dragLean, sleep);
        moveHands(t, dt, held, flight, dragLean, sleep, petting);
        flap = held * 0.76 * Math.sin(t * 14);
        app.stage.y = -(flight * (18 + 5 * Math.sin(wind * 9 - 1)) + 5 * held) * model.scale.y;
        if (sleep > 0.8 && t >= nextZ) {
          particle('sleep', 610 + Math.random() * 35, 150);
          nextZ = t + 0.75;
        }
        if (!closeUp && flight + held > 0.25 && t >= nextFeather) {
          particle('feather', Math.random() < 0.5 ? 150 : 775, 400 + Math.random() * 170);
          nextFeather = t + 0.42;
        }
        debug.sleep = sleep;
        const fps = document.body.dataset.eco !== 'true' || dragging || t - lastInteraction < 5
          ? 60 : sleeping ? 12 : 30;
        if (fps !== fpsLimit) {
          fpsLimit = fps;
          app.ticker.maxFPS = fps;
          PIXI.Ticker.shared.maxFPS = fps;
        }
        if (sleeping !== (sleep > 0.8)) {
          sleeping = sleep > 0.8;
          report(sleeping ? 'sleep' : 'wake');
        }
        debug.reaction = reaction;
      }
      for (const [channel, value] of Object.entries(values)) {
        const isPupil = channel === 'pupilX' || channel === 'pupilY';
        write(channel, gazeFilter && isPupil ? 0 : value);
      }
      debug.values = values;
      debug.revision++;
    });
    if (winged) {
      const pivot = core.getParameterIndex('ParamWingRootSwing');
      const breathIndex = core._model.parameters.ids.indexOf('ParamBreath');
      const bend = ['ParamPartWing11', 'ParamPartWing12', 'ParamPartWing1Y',
                    'ParamPartWing21', 'ParamPartWing22', 'ParamPartWing2Y']
        .map(id => core.getParameterIndex(id));
      internal.on('beforeModelUpdate', () => {
        for (const index of bend) core.setParameterValueByIndex(index, 0);
        const time = now();
        if (breathIndex >= 0) {
          // A short inhale and longer exhale, both easing at the ends.
          const phase = ((time - breathAt) % 4.8) / 4.8;
          const progress = phase < 0.42 ? phase / 0.42 : (1 - phase) / 0.58;
          const breath = 0.12 + 0.76 * smooth(progress);
          core.setParameterValueByIndex(breathIndex, breath);
          debug.breath = breath;
        }
        const elapsed = time - windAt;
        const swing = elapsed >= 0 && elapsed < 3
          ? Math.sin(elapsed * 9) * Math.sin(Math.PI * elapsed / 3) : 0;
        core.setParameterValueByIndex(pivot, clamp(swing + flap, -1, 1));
      });
    }
    if (nativeGaze) {
      const fade = (value, start, end) => smooth(clamp((value - start) / (end - start), 0, 1));
      const { CanvasOriginX, CanvasOriginY, PixelsPerUnit } = canvasInfo;
      const regions = [
        ['ArtMeshFrontHairL', 'hair', (px, py) => fade(py, 188, 394)],
        ['ArtMeshFrontHairR', 'hair', (px, py) => fade(py, 188, 394)],
        ['ArtMeshBackHair', 'hair', (px, py) => fade(py, 236, 492) * 1.25],
        ['ArtMeshHeadwear', 'ribbon', (px, py) => fade(py, 198, 250) * (1 - fade(px, 389, 409))],
        // The bow shares the torso mesh. Keep its knot and nearby collar anchored.
        ['ArtMeshTopwear', 'chestBow', (px, py) =>
          fade(px, 432, 460) * (1 - fade(px, 514, 542)) *
          fade(py, 303, 343) * (1 - fade(py, 358, 382))],
        ['ArtMeshTopwear', 'skirt', (px, py) => fade(py, 770, 1310)],
      ];
      const moving = regions.flatMap(([id, type, weight]) => {
        const index = drawables.ids.indexOf(id);
        if (index < 0) return [];
        const neutral = drawables.vertexPositions[index];
        const points = [];
        for (let i = 0; i < neutral.length; i += 2) {
          const px = CanvasOriginX + neutral[i] * PixelsPerUnit;
          const py = CanvasOriginY - neutral[i + 1] * PixelsPerUnit;
          const influence = weight(px, py);
          if (influence > 0) points.push({ i, influence, side: clamp((px - 480) / 360, -1, 1) });
        }
        return [{ index, type, points }];
      });
      const springs = {
        hair: { offset: 0, velocity: 0, stiffness: 94, damping: 9 },
        ribbon: { offset: 0, velocity: 0, stiffness: 65, damping: 6 },
        chestBow: { offset: 0, velocity: 0, stiffness: 110, damping: 9 },
        skirt: { offset: 0, velocity: 0, stiffness: 39, damping: 6.5 },
      };
      let lastTime = now();
      let lastX = x;
      const originalUpdate = core.update.bind(core);
      core.update = () => {
        originalUpdate();
        const time = now();
        const dt = clamp(time - lastTime, 1 / 240, 1 / 30);
        const turn = clamp((x - lastX) / dt, -7, 7);
        lastTime = time;
        lastX = x;
        const elapsed = time - fabricAt;
        const gust = elapsed < 2.6 ? Math.sin(elapsed * 6) * Math.sin(Math.PI * elapsed / 2.6) : 0;
        const bowTime = time - reactionAt;
        const bowSwing = reaction === 'bow' && bowTime < 1.5
          ? 13 * Math.sin(bowTime * 11) * Math.exp(-2 * bowTime) : 0;
        const drive = {
          hair: -2.8 * turn + 13 * gust - 12 * dragLean,
          ribbon: -3.2 * turn + 19 * gust - 18 * dragLean,
          chestBow: bowSwing - 1.5 * turn + 5 * gust - 10 * dragLean,
          skirt: -1.2 * turn + 22 * gust + 2 * Math.sin(time * 2.2) - 15 * dragLean,
        };
        for (const [type, spring] of Object.entries(springs)) {
          spring.velocity += (spring.stiffness * (drive[type] - spring.offset) - spring.damping * spring.velocity) * dt;
          spring.offset += spring.velocity * dt;
        }
        for (const { index, type, points } of moving) {
          const vertices = drawables.vertexPositions[index];
          const offset = springs[type].offset / PixelsPerUnit;
          for (const { i, influence, side } of points) {
            vertices[i] += offset * influence;
            vertices[i + 1] -= offset * influence * side * (type === 'skirt' ? 0.26 : 0.12);
          }
        }
        debug.secondaryMotion = Object.fromEntries(Object.entries(springs).map(([type, spring]) => [type, spring.offset]));
      };
      button('fabric').disabled = false;
      button('fabric').hidden = false;
    }
    // We drive eye openness in the same pass as head and mouth parameters.
    internal.eyeBlink = undefined;
    window.__mikaCubism = { model, app, debug };
    for (const id of ['blink', 'talk', 'wind', 'view']) button(id).disabled = false;
    for (const id of ['turn', 'gaze', 'breath', 'all']) {
      const control = button(id);
      if (control) control.disabled = id === 'all' && !nativeGaze;
    }
    status.textContent = '移动鼠标或手指跟随 · 空格眨眼';
  } catch (error) {
    console.error(error);
    status.textContent = '模型加载失败：' + (error.message || error);
  }
})();









