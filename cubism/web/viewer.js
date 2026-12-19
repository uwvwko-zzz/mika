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
    // The neck bow is painted into the torso atlas, so the alternative
    // neckline uses the same UVs and follows all existing cloth deformers.
    if(desktop && nativeGaze){
      const original=model.textures[0];
      const neckArt=await PIXI.Texture.fromURL("../limb-parts/NeckReference.png");
      let plain;
      function collarTexture(){
        const source=original.baseTexture.resource.source;
        const atlas=document.createElement('canvas');
        atlas.width=source.width; atlas.height=source.height;
        const c=atlas.getContext('2d');
        c.drawImage(source,0,0);
        c.translate(324,0); c.scale(.2,.2);
        // Isolate the painted neck and clavicles inside the torso UV island.
        // The jaw and hair are animated separately above this layer.
        // Extend the adjacent lavender hair into the old collar margins.
        // Keep the neck narrower under the jaw and flare only at the shoulders.
        const art=neckArt.baseTexture.resource.source;
        for(const mirror of [false,true]){
          c.save();
          if(mirror){c.translate(812,0);c.scale(-1,1);}
          c.clip(new Path2D('M264 47 L282 16 H337 V148 L241 161 L232 150 Q277 137 264 47Z'));
          c.drawImage(art,540,209,62,66,230,14,112,154);
          c.restore();
        }
        const left='M25 226 Q207 190 285 137 C310 119 309 79 306 39';
        const right='M505 39 C502 79 501 119 526 137 Q604 190 786 227';
        const neck=new Path2D(left+' L306 16 H505 L505 39 '+right.slice(7)+' L780 351 L642 486 L563 524 L561 569 L501 596 L464 624 L429 611 Q406 548 383 611 L348 624 L311 596 L251 569 L249 524 L161 535 L59 399Z');
        c.save();
        c.clip(neck);
        c.drawImage(art,429,209,530,341,0,14,812,612);
        const blend=c.createLinearGradient(0,425,0,620);
        blend.addColorStop(0,'#fce8e400');
        blend.addColorStop(1,'#fce8e4');
        c.fillStyle=blend;c.fillRect(0,425,812,205);
        c.restore();
        c.strokeStyle='#795261be';c.lineWidth=5;
        c.stroke(new Path2D(left+' '+right));
        return PIXI.Texture.from(atlas);
      }
      function updateNeckBow(){
        model.textures[0]=document.body.dataset.neckBow==='false' ? (plain??=collarTexture()) : original;
      }
      document.addEventListener('mika-neckBow',updateNeckBow);
      updateNeckBow();
    }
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
      ankle.addColorStop(1,'#fce9e5');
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
      // Carry the leg palette into the exposed ankle between the shoe wings.
      const cx=side<0?421:543;
      const strip=ctx.getImageData(cx-20,shoeY,40,78);
      const pixels=strip.data;
      for(let i=0;i<pixels.length;i+=4){
        const x=i/4%40-20, y=Math.floor(i/160);
        const w=clamp((18-Math.abs(x))/4,0,1)*clamp((74-y)/20,0,1)
          *clamp((pixels[i+1]-195)/24,0,1)*clamp((12-Math.abs(pixels[i+2]-pixels[i+1]))/7,0,1);
        pixels[i]+=12*w; pixels[i+1]+=7*w; pixels[i+2]+=w;
      }
      ctx.putImageData(strip,cx-20,shoeY);
      return canvas;
    }
    let footArt;
    // Each drawing has its own ankle and toe line in the approved sheet.
    const footCuts=[
      [320,830,'M305 830 L336 830 Q335 846 339 863 Q336 879 340 907 L344 948 Q344 967 340 984 Q339 994 330 991 L311 981 Q301 974 296 958 Q292 949 297 927 Q301 900 296 881 Q294 872 300 860 Q306 849 305 830Z'],
      [401,880,'M385 880 L417 880 Q414 900 418 919 Q415 931 417 944 L409 998 Q408 1014 398 1027 Q385 1041 367 1046 Q354 1049 354 1036 Q353 1014 361 987 L376 932 L377 915 Q383 899 385 880Z'],
      [1043,830,'M1028 830 L1059 830 Q1058 850 1062 862 L1059 883 L1066 947 Q1067 961 1062 985 Q1060 997 1048 993 Q1026 985 1019 958 Q1015 946 1020 919 L1022 895 Q1016 875 1025 858 Q1029 848 1028 830Z'],
      [1126,880,'M1110 880 L1142 880 Q1138 904 1143 922 Q1140 935 1144 945 L1133 1000 Q1131 1020 1116 1033 Q1102 1046 1084 1048 Q1073 1049 1075 1028 Q1078 1006 1088 979 L1101 929 Q1100 911 1105 901Z']
    ];
    function unshod(texture,side,stockings){
      const canvas=document.createElement('canvas');
      canvas.width=texture.width; canvas.height=texture.height;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(texture.baseTexture.resource.source,0,0,canvas.width,1340,0,0,canvas.width,1340);
      const [x,y,path]=footCuts[(stockings?2:0)+(side>0?1:0)];
      // Keep the ankle width fixed and preserve the forefoot proportions.
      const cut=document.createElement('canvas');
      cut.width=140;cut.height=175;
      const pen=cut.getContext('2d');
      pen.translate(70-x,-y);
      pen.clip(new Path2D(path));
      pen.drawImage(footArt,0,0);
      // The shoe measures 52-53 px across the ball, excluding wing trim.
      // The two painted views span ~50 and ~55 px respectively.
      const end=side>0?168:164;
      const height=210;
      // Preserve the calf-to-ankle distance, then foreshorten the toe arc.
      const sourceY=t=>end*(.71*t+.29*t*t*t);
      const ankleScale=side>0?1.06:1.1;
      const ballScale=side>0?.84:.92;
      for(let row=0;row<height;row++){
        const t=row/height;
        const taper=smooth(clamp(t/.53,0,1));
        const factor=ankleScale+(ballScale-ankleScale)*taper;
        const offset=side>0?20*t:3*t;
        const left=(side<0?420:544)+offset-70*factor;
        const top=sourceY(t);
        ctx.drawImage(cut,0,top,140,sourceY((row+1)/height)-top,left,1340+row,140*factor,1);
      }
      // Match the ankle midtone to this specific calf, keeping painted shadows.
      const center=side<0?420:544;
      const patch=ctx.getImageData(center-80,1332,160,290);
      const pixels=patch.data;
      if(stockings && side<0){
        for(let row=8;row<51;row++) for(let col=73;col<86;col++){
          const k=4*(row*160+col);
          if(pixels[k]-pixels[k+2]>18) pixels.copyWithin(k,k+32,k+35);
        }
      }
      for(let channel=0;channel<3;channel++){
        let delta=0;
        for(let row=0;row<8;row++) for(let col=74;col<=86;col++){
          const k=4*(row*160+col)+channel;
          delta+=(pixels[k]-pixels[k+8*640])/104;
        }
        for(let i=8*640+channel;i<pixels.length;i+=4){
          pixels[i]+=delta*(1-.45*smooth(clamp((i/640-35)/180,0,1)));
        }
      }
      ctx.putImageData(patch,center-80,1332);
      // Carry the last calf cross-section through the ankle transition.
      const joint=ctx.getImageData((side<0?420:544)-18,1339,36,38);
      const rgba=joint.data;
      for(let row=1;row<38;row++){
        const blend=smooth(row/37);
        for(let j=0;j<144;j+=4){
          if(rgba[j+3]<160) continue;
          for(let channel=0;channel<3;channel++){
            const k=row*144+j+channel;
            rgba[k]=rgba[j+channel]*(1-blend)+rgba[k]*blend;
          }
        }
      }
      ctx.putImageData(joint,(side<0?420:544)-18,1339);
      return PIXI.Texture.from(canvas);
    }
    function updateStockings() {
      const visible = document.body.dataset.stockings !== 'false';
      for (const leg of legs) {
        if (!visible && !leg.base) leg.base = fitUnderSkirt(buildLegBase(leg.source, leg.side), false);
      }
      for (const leg of legs) {
        // Both textures share UVs. Keep the live mesh and its spring state.
        const dressed=visible ? leg.original : leg.base;
        const key=visible?'stockingFoot':'bareFoot';
        leg.mesh.shader.texture=document.body.dataset.shoes==='false'
          ? (leg[key] ??= unshod(dressed,leg.side,visible)) : dressed;
      }
    }
    function makeLeg(texture, side) {
      const source = texture;
      texture = fitUnderSkirt(source, true);
      // Full-canvas artwork. Pin the stocking tops and bend below the skirt.
      const columns=21, rows=129;
      const mesh = new PIXI.SimplePlane(texture, columns, rows);
      const buffer = mesh.geometry.getBuffer('aVertexPosition');
      // Rows above the lace are transparent in the standing source.
      // Exclude them so changing UVs cannot pull the garter over the dress.
      const indices=mesh.geometry.getIndex();
      const firstRow=Math.round(820*(rows-1)/texture.height);
      indices.update(indices.data.slice(firstRow*(columns-1)*6));
      const rest = buffer.data.slice();
      // Concentrate columns around each leg while preserving source UVs.
      const uv=mesh.geometry.getBuffer('aTextureCoord');
      for(let i=0;i<rest.length;i+=2){
        const column=(i/2)%columns;
        if(column===0 || column===20) continue;
        rest[i]=buffer.data[i]=486+side*58+(column-10)*10;
        uv.data[i]=rest[i]/texture.width;
      }
      uv.update();
      legs.push({ side, buffer, rest, mesh, source, uv, first:firstRow*columns*2, original: texture,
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
        const joint=bendPose && seat ? seat.leg(side,t-seatedAt,bendPose,sleep,held) : null;
        const {uv}=leg;
        const center=482+side*53;
        for (let i = leg.first; i < rest.length; i += 2) {
          const y = rest[i + 1];
          const thigh = clamp((y - 846) / 204, 0, 1);
          const shin = clamp((y - 1020) / 440, 0, 1);
          const drift=leg.thighOffset*thigh*(1-shin)+leg.offset*shin;
          const foot=smooth(shin);
          const x=rest[i];
          if(!joint && leg.wasBent) uv.data[i+1]=y/leg.source.height;
          buffer.data[i]=x+drift;
          buffer.data[i+1]=y-lift*foot;
          if(!joint) continue;

          const p=bendPose, dx=x-center;
          // Slide the upper texture behind the lace. Keep the projected
          // surface continuous across the knee with no stacked triangles.
          const cap=clamp(Math.abs(dx)/32,0,1);
          const arc=1-Math.sqrt(1-cap*cap);
          const hem=820-140*p-(24-34*arc)*p;
          const visibleTop=1030+hem-joint.kneeY;
          const cover=1-smooth(clamp((y-825)/205,0,1));
          const sample=y+(visibleTop-820)*clamp((1030-y)/210,0,1);
          uv.data[i+1]=sample/leg.source.height;
          const along=sample-1030;
          const ankle=310;
          const length=along>0 ? Math.min(along,ankle)*joint.depth+Math.max(0,along-ankle) : along;
          const width=1+p*(.34-.11*smooth(clamp((sample-1050)/100,0,1))-.23*smooth(clamp((sample-1150)/200,0,1)));
          const angle=joint.toe*smooth(clamp((sample-1320)/70,0,1));
          const lateral=dx*width-side*8*p*smooth(clamp((sample-1040)/88,0,1))*(1-foot);
          const below=Math.max(0,sample-1340);
          buffer.data[i]=center+joint.kneeX*(1-cover*.4)+lateral*joint.cos
            -length*joint.sin-below*Math.sin(angle)+drift*(1-p);
          buffer.data[i+1]=joint.kneeY+length*joint.cos+lateral*joint.sin
            +below*(Math.cos(angle)-1)+dx*Math.sin(angle)-lift*foot*(1-p);
        }
        if(joint || leg.wasBent) uv.update();
        leg.wasBent=!!joint;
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
      hands.push({ side, buffer, weights, wrist, mesh, frame, angle: 0, velocity: 0, curl: 0 });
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
        const angle = hand.angle + (side < 0 ? startLift(greeting) * (.17 - hand.angle) : 0);
        const c = Math.cos(angle), s = Math.sin(angle);
        let i = 0;
        // Apply the seated turn directly to the hand vertices. PIXI has
        // already computed world transforms when Cubism updates the cuff.
        const seatedReach=seatReach();
        const turn=.61*seatedReach;
        for (const { dx, dy, bend, finger, thumb } of weights) {
          // Turn the back of the hand edge-on before the palm becomes visible.
          const roll=side<0?smooth(clamp((greeting-.17)/.25,0,1)):0;
          const fold=roll*bend*(.82*dx+.57*dy)*.42;
          const x = dx - .82*fold - (dx + 37) * .2 * finger * hand.curl - 2 * thumb * hand.curl;
          const y = dy - .57*fold - (finger * 5 + thumb * 2) * hand.curl;
          // Round the exposed attachment edge under the lip of the cuff.
          const tuck=side<0 ? startLift(greeting)*smooth(clamp((-dy-7)/27,0,1)) : 0;
          const across=clamp((dx-20)/14,-1,1);
          const reach=stretch*smooth(clamp((-dy+5)/39,0,1));
          const px=x+reach*(20-2*across*across+2*across)-tuck*(3+across*2)+bend*((c-1)*x-s*y);
          const py=y-reach*(16-7*across)+tuck*(6*across*across-2)+bend*(s*x+(c-1)*y);
          // Bend along the forearm centreline. Rotate each cross-section
          // at the tangent angle so the cuff cannot flare into a wedge.
          let u=px, v=py;
          if(turn){
            const ax=-.56, ay=Math.sqrt(1-ax*ax);
            const along=(px-22)*ax+(py+33)*ay;
            const acrossArm=(px-22)*ay-(py+33)*ax;
            const arc=clamp(along,0,46);
            const angleAt=turn*arc/46;
            const cs=Math.cos(angleAt), sn=Math.sin(angleAt);
            const length=46*sn/turn+(along-arc)*cs+acrossArm*sn;
            const normal=46*(cs-1)/turn-(along-arc)*sn+acrossArm*cs;
            u=22+ax*length+ay*normal;
            v=-33+ay*length-ax*normal;
          }
          buffer.data[i++]=wrist-side*(u+24*seatedReach);
          buffer.data[i++]=48+v-17*bendPose;
        }
        buffer.update();
      }
    }
    // Exchange drawings during the turn, with both cuffs following the same path.
    const revealArm=v=>v>=.42?1:0;

    const startLift=v=>clamp(v/.445,0,1);
    async function makeGreetingArm(){
      const source=await PIXI.Texture.fromURL('../limb-parts/WaveSleeve_R.png');
      // Keep the painted palm and forearm. The original model supplies the robe.
      const canvas=document.createElement('canvas');
      canvas.width=source.width; canvas.height=source.height;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(source.baseTexture.resource.source,0,0);
      ctx.globalCompositeOperation='destination-in';
      for(const axis of [[625,0,775,0],[0,716,0,910]]){
        const mask=ctx.createLinearGradient(...axis);
        mask.addColorStop(0,'#fff');mask.addColorStop(1,'transparent');
        ctx.fillStyle=mask;ctx.fillRect(0,0,canvas.width,canvas.height);
      }
      const hemCanvas=document.createElement('canvas');
      hemCanvas.width=canvas.width; hemCanvas.height=canvas.height;
      const hemCtx=hemCanvas.getContext('2d');
      hemCtx.drawImage(source.baseTexture.resource.source,0,0);
      hemCtx.globalCompositeOperation='destination-in';
      const edge=hemCtx.createLinearGradient(0,655,0,865);
      edge.addColorStop(0,'transparent');edge.addColorStop(1,'white');
      hemCtx.fillStyle=edge;hemCtx.fillRect(0,0,canvas.width,canvas.height);
      const hemTexture=PIXI.Texture.from(hemCanvas);
      hemTexture.baseTexture.mipmap=PIXI.MIPMAP_MODES.ON;
      const hem=new PIXI.SimplePlane(hemTexture,33,49);
      const hemBuffer=hem.geometry.getBuffer('aVertexPosition');
      // The thumb crosses the near face of the palm during supination.
      const thumbCanvas=document.createElement('canvas');
      thumbCanvas.width=canvas.width; thumbCanvas.height=canvas.height;
      const thumbCtx=thumbCanvas.getContext('2d');
      thumbCtx.clip(new Path2D('M318 92 H380 V234 L306 205 L322 171 Z'));
      thumbCtx.drawImage(canvas,0,0);
      ctx.globalCompositeOperation='destination-out';
      ctx.fill(new Path2D('M318 92 H380 V215 L320 180 Z'));
      const thumbTexture=PIXI.Texture.from(thumbCanvas);
      thumbTexture.baseTexture.mipmap=PIXI.MIPMAP_MODES.ON;
      const nearThumb=new PIXI.SimplePlane(thumbTexture,33,49);
      const thumbBuffer=nearThumb.geometry.getBuffer('aVertexPosition');
      nearThumb.alpha=0;
      const texture=PIXI.Texture.from(canvas);
      texture.baseTexture.mipmap=PIXI.MIPMAP_MODES.ON;
      const arm=new PIXI.SimplePlane(texture,33,49);
      const buffer=arm.geometry.getBuffer('aVertexPosition');
      const hand=hands.find(h=>h.side<0);
      const fade=(v,a,b)=>smooth(clamp((v-a)/(b-a),0,1));
      const joints=[];
      for(let i=0;i<buffer.data.length;i+=2){
        const px=buffer.data[i], py=buffer.data[i+1];
        // Scale around the wrist, fading out before the embroidered cuff.
        const palm=(1-fade(py,250,365))*(1-fade(px,410,540));
        // Follow the angled forearm centreline and taper into the cuff.
        const band=fade(py,200,283)*(1-fade(py,350,434))*(1-fade(px,390,455));
        const axis=310+.29*(py-288);
        const x=px+.27*(px-310)*palm+.26*band*(px-axis);
        const y=py+.152*(py-288)*palm;
        joints.push({x,y,palm,wrist:1-fade(y,228,360), elbow:1-fade(x,390,770),
          tail:fade(y,630,1500), forearm:1-fade(y,310,495)});
      }
      // Match the resting sleeve and hand, keeping gold trim out of the skin mask.
      const layer=new PIXI.Container();
      layer.filters=[new PIXI.Filter(undefined, `
        varying vec2 vTextureCoord;
        uniform sampler2D uSampler;
        void main(){
          vec4 p=texture2D(uSampler,vTextureCoord);
          vec3 rgb=p.rgb/max(.001,p.a);
          float shade=smoothstep(.001,.095,rgb.b-rgb.r);
          float depth=smoothstep(.03,.36,1.0-rgb.g);
          float skin=smoothstep(.055,.11,rgb.r-rgb.g)*(1.-smoothstep(.028,.08,rgb.g-rgb.b));
          float silk=(1.-shade)*(1.-skin)*(1.-smoothstep(.02,.07,rgb.g-rgb.b));
          rgb-=vec3(.085,.044,.028)*shade*depth;
          rgb+=silk*vec3(.006,.035,.015)*smoothstep(.69,.88,rgb.r);
          rgb+=skin*vec3(.002,.049,.058)*smoothstep(.85,.99,rgb.r);
          rgb-=skin*vec3(.052,.065,.041)*(1.-smoothstep(.73,.865,rgb.g));
          rgb=mix(rgb,vec3(dot(rgb,vec3(.3,.59,.11))),.085);
          gl_FragColor=vec4(clamp(rgb,0.,1.)*p.a,p.a);
        }`)];
      layer.filters[0].resolution=2.5;
      arm.alpha=0;

      layer.addChild(arm,hem,nearThumb);
      hem.alpha=0;
      app.stage.addChild(layer);
      let lag=0;
      return (amount,beat)=>{
        nearThumb.alpha=arm.alpha=revealArm(amount);
        // Both worldAlpha values are committed together on the next scene update.
        hand.mesh.alpha=1-arm.alpha;
        hem.alpha=smooth(clamp((amount-.535)/.15,0,1));

        if(!arm.alpha) { lag=0; return; }

        layer.position.set(model.x+369*model.scale.x,model.y+364*model.scale.y);
        layer.scale.set(.268*model.scale.x,.32*model.scale.y);
        lag+=.12*(beat-lag);
        const lift=clamp((amount-.445)/.555,0,1);
        // Project the palm about its long axis. Keep finite thickness at the edge.
        const turnPhase=clamp((amount-.42)/.44,0,1);
        const rollAngle=turnPhase<.36
          ? .72*smooth(turnPhase/.36)
          : .72+(Math.PI/2-.72)*smooth((turnPhase-.36)/.64);
        const open=Math.sin(rollAngle);
        const width=Math.hypot(.78*Math.cos(rollAngle),open);
        const thumbOpen=smooth(clamp(turnPhase/.62,0,1));
        const angle=(.20+.245*beat*open)*lift-.44*(1-lift);
        const travel=(.445-amount)*250;
        let j=0;
        for(const {x,y,palm,wrist,elbow,tail,forearm} of joints){
          const t=wrist*angle,c=Math.cos(t),sn=Math.sin(t);
          // Preserve the base attachment while the tip leads the roll.
          const thumb=fade(x,344,403)*(1-fade(y,190,270));
          const tips=(1-fade(y,48,188))*palm;
          const trail=(lag-beat)*open*lift;
          const fold=(1-width)*palm*(.94*(x-310)-.34*(y-288));
          const dx=(x-310)-.94*fold-thumb*6
            +tips*(17*trail);
          // Compensate for the narrower horizontal scale as the hand turns sideways.
          const dy=(y-288)*(1+.08*(1-lift)*palm)+.34*fold+thumb*11*(1-thumbOpen);
          let u=dx-505+(c-1)*dx-sn*dy;
          let v=dy-182-62*elbow*(1-tail)*lift+sn*dx+(c-1)*dy;
          u+=elbow*((22*beat+tail*19*lag+forearm*beat*28)*lift);
          const turn=-(1-lift)*.28*elbow*(1-tail);
          const rotate=-.37*(1-lift)*forearm*elbow;
          const rx=u+475, ry=v+20;
          u+=rx*(Math.cos(rotate)-1)-ry*Math.sin(rotate);
          v+=rx*Math.sin(rotate)+ry*(Math.cos(rotate)-1);
          const low=(1-lift)*elbow;
          v+=elbow*Math.max(0,travel)*3;
          u-=low*(236+forearm*8);
          v+=low*(368+68*forearm);
          const sweep=(1-thumbOpen)*(1-fade(y,105,218));
          const a=t+rotate+turn;
          // Rotate the tip toward the viewer around its base, retaining its length.
          // Foreshorten toward the camera without sweeping across the palm.
          const tx=-8*sweep;
          const ty=27*sweep;
          thumbBuffer.data[j]=u*Math.cos(turn)-v*Math.sin(turn)+tx*Math.cos(a)-ty*Math.sin(a);
          thumbBuffer.data[j+1]=u*Math.sin(turn)+v*Math.cos(turn)+tx*Math.sin(a)+ty*Math.cos(a);
          buffer.data[j++]=u*Math.cos(turn)-v*Math.sin(turn)-tail*(1-lift)*(354-65*lift);
          buffer.data[j++]=u*Math.sin(turn)+v*Math.cos(turn)+tail*(1-lift)*304;
        }
        buffer.update();
        hemBuffer.data.set(buffer.data);
        hemBuffer.update();
        thumbBuffer.update();
      };
    }
    let poseGreeting;
    const fullHeight = 1640;
    if (showLimbs) {
      if(desktop) footArt=(await PIXI.Texture.fromURL('../limb-parts/FootReference.png')).baseTexture.resource.source;
      const names = ['Arm_R', 'Arm_L', 'Leg_R', 'Leg_L'];
      const textures = await Promise.all(names.map(name =>
        PIXI.Texture.fromURL('../limb-parts/' + name + '_Fitted.png?v=2')));
      textures.forEach((texture, i) => {
        const rig = names[i].startsWith('Leg_') ? makeLeg : makeHand;
        limbs.addChild(desktop && PIXI.SimplePlane
          ? rig(texture, names[i].endsWith('_R') ? -1 : 1) : new PIXI.Sprite(texture));
      });
      app.stage.addChild(limbs);
      if (hands.length === 2) poseGreeting=await makeGreetingArm();
      if (legs.length) {
        document.addEventListener('mika-stockings', updateStockings);
        document.addEventListener('mika-shoes', updateStockings);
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
    let seat=null, seated=false, seatedAt=0, seatPhase=0, bendPose=0;
    let standingY=0, pendingAction=null, lastPoseAt=0;
    const seatReach=()=>smooth(clamp((seatPhase-.09)/.46,0,1));

    function poseSeated(on){
      if(!seat) return;
      if(on) pendingAction=null;
      if(seated===on) return;
      interact();
      seated=on;
      lastPoseAt=now();
      if(on){
        if(!seatPhase) seatedAt=lastPoseAt;
        waveAt=stretchAt=-Infinity;
        greeting=stretch=0;
        poseGreeting?.(0,0);
      }
    }
    function positionPose(){
      model.y=standingY+(closeUp||!seat?0:seat.drop*bendPose*model.scale.y);
      limbs.position.copyFrom(model.position);
    }
    // Move the model and its limbs before PIXI computes world transforms, including on reversal.
    function updateSeat(){
      if(!seat || (!seated && !seatPhase)) return;
      const t=now(), dt=Math.max(0,t-lastPoseAt);
      lastPoseAt=t;
      seatPhase=clamp(seatPhase+dt/(seated?1.30:-1.16),0,1);
      bendPose=smooth(seatPhase);
      seat.pose(bendPose);
      positionPose();
      if(!seatPhase && pendingAction){
        const next=pendingAction;
        pendingAction=null;
        button(next).click();
      }
    }
    let fabricAt = -10;
    const stretchDuration=3.25;
    // Shoulder centres in the model's neutral canvas, above the arm frills.
    const shoulderX=103, shoulderY=319;
    const armAngle=side=>-side*stretch*40*Math.PI/180;
    let stretchAt=-Infinity, stretch=0, silkLag=0;
    let waveAt = -Infinity, greeting = 0, flick = 0;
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

    const hat=desktop && winged && window.makeSantaHat?.(character,model,drawables,canvasInfo);
    document.addEventListener('mika-santa-hat',layout);
    function layout() {
      const width = stage.clientWidth, height = stage.clientHeight;
      if (!width || !height) return;
      app.renderer.resize(width, height);
      const room=hat && document.body.dataset.santaHat!=='false' ? 84 : 0;
      if(hat) hat.visible=!!room;
      const scale = Math.min(width / internal.originalWidth, height / (showLimbs ? fullHeight+room : internal.originalHeight)) * 0.96;
      model.scale.set(scale * (closeUp ? ((headOnly || upperBody) ? 1.6 : 3.25) : 1));
      model.x = (width - model.width) / 2;
      model.y = closeUp ? height * 0.48 - model.height * (headOnly ? 0.24 : upperBody ? 0.22 : 0.115) : (height - (showLimbs ? fullHeight * scale : model.height)) / 2;
      model.y+=room*scale*(closeUp?1.45:.5);
      limbs.position.copyFrom(model.position);
      limbs.scale.copyFrom(model.scale);
      standingY=model.y;
      positionPose();
    }
    new ResizeObserver(layout).observe(stage);
    layout();

    stage.addEventListener('pointermove', event => {
      const bounds = stage.getBoundingClientRect();
      // The desktop pet tracks the cursor within a halo around its window
      // (see cursorTimer in main.cjs); spread the follow angle over that area
      // so the eyes still reach full deflection at the halo edge, not at the
      // window border.
      const pad = desktop ? Math.max(bounds.width, bounds.height) * 1.2 : 0;
      const halfWidth = bounds.width / 2 + pad;
      const halfHeight = bounds.height / 2 + pad;
      nx = clamp((event.clientX - bounds.left - bounds.width / 2) / halfWidth, -1, 1);
      ny = clamp((event.clientY - bounds.top - bounds.height / 2) / halfHeight, -1, 1);
    });
    stage.addEventListener('pointerleave', () => { nx = ny = 0; });
    button('blink').addEventListener('click', triggerBlink);
    button('talk').addEventListener('click', () => { talkAt = now(); });
    button('wind').addEventListener('click', () => { windAt = now(); });
    if (desktop && hands.length === 2 && button('wave')) {
      button('wave').disabled = false;
      button('wave').addEventListener('click', () => {
        if(seated && !seatPhase) poseSeated(false);
        if(seatPhase){pendingAction='wave'; poseSeated(false); return;}
        if (dragging || stretch || now()-stretchAt<stretchDuration || now() - waveAt < 2.35) return;
        interact();
        poseSeated(false);
        waveAt = now();
      });
    }
    if(desktop && hands.length===2 && button('stretch')){
      button('stretch').disabled=false;
      button('stretch').addEventListener('click',()=>{
        if(seated && !seatPhase) poseSeated(false);
        if(seatPhase){pendingAction='stretch'; poseSeated(false); return;}
        if(dragging || greeting || now()-waveAt<2.35 || now()-stretchAt<stretchDuration) return;
        interact();
        poseSeated(false);
        stretchAt=now();
      });
    }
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
      // Click-through hit test: only opaque character pixels should catch the
      // mouse. The whole window rectangle is transparent, so a low-resolution
      // alpha mask of the rendered stage is kept up to date and sampled under
      // the cursor; the result is reported to the main process, which toggles
      // ignore-mouse-events for the window. While dragging, the window must
      // keep receiving the mouse even if the pointer leaves the silhouette.
      let hitMask = null;
      let hitMaskAt = -Infinity;
      let lastHit = null;
      let lastPointer = null;
      function refreshHitMask() {
        const width = stage.clientWidth, height = stage.clientHeight;
        if (!width || !height) return;
        const mw = Math.max(24, Math.round(width / 8));
        const mh = Math.max(24, Math.round(height / 8));
        const rt = PIXI.RenderTexture.create({ width: mw, height: mh, resolution: 1 });
        try {
          app.renderer.render(app.stage, rt, true,
            new PIXI.Matrix(mw / width, 0, 0, mh / height, 0, 0));
          hitMask = { width: mw, height: mh, data: app.renderer.plugins.extract.pixels(rt) };
        } catch {
          hitMask = null;
        } finally {
          rt.destroy(true);
        }
      }
      function cursorOverCharacter(clientX, clientY) {
        const width = stage.clientWidth, height = stage.clientHeight;
        if (!width || !height) return false;
        const rect = stage.getBoundingClientRect();
        if (!rect.width || !rect.height) return false;
        const t = now();
        if (t - hitMaskAt > 0.2) {
          hitMaskAt = t;
          refreshHitMask();
        }
        if (!hitMask) return false;
        const x = (clientX - rect.left) / rect.width * width;
        const y = (clientY - rect.top) / rect.height * height;
        const col = Math.floor(x / width * hitMask.width);
        // WebGL framebuffer rows run bottom-up.
        const row = Math.floor((1 - y / height) * hitMask.height);
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const c = col + dc, r = row + dr;
            if (c < 0 || r < 0 || c >= hitMask.width || r >= hitMask.height) continue;
            if (hitMask.data[(r * hitMask.width + c) * 4 + 3] > 16) return true;
          }
        }
        return false;
      }
      function reportHit(over) {
        if (pointerId !== null) over = true;
        if (over === lastHit) return;
        lastHit = over;
        window.mikaHit?.(over);
      }
      stage.addEventListener('pointermove', event => {
        lastPointer = { x: event.clientX, y: event.clientY };
        reportHit(cursorOverCharacter(event.clientX, event.clientY));
      });
      stage.addEventListener('pointerleave', () => {
        lastPointer = null;
        reportHit(false);
      });
      stage.addEventListener('pointerup', () => {
        if (lastPointer) reportHit(cursorOverCharacter(lastPointer.x, lastPointer.y));
      });
      new ResizeObserver(() => { hitMaskAt = -Infinity; }).observe(stage);
      // Poses and idle motion change the silhouette, so refresh the mask even
      // when the pointer is still, and re-evaluate the hovered pixel.
      setInterval(() => {
        if (document.hidden || !lastPointer) return;
        refreshHitMask();
        hitMaskAt = now();
        reportHit(cursorOverCharacter(lastPointer.x, lastPointer.y));
      }, 250);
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
        if(dragging) stretchAt=-Infinity;
        const elapsedStretch=t-stretchAt;
        stretch=stretchAt===-Infinity ? Math.max(0,stretch-3*dt) :
          smooth(clamp(elapsedStretch/1.15,0,1))*smooth(clamp((stretchDuration-elapsedStretch)/1.2,0,1));
        // Let the eyes soften first and the jaw relax at full extension.
        const squint=smooth(clamp((stretch-.06)/.84,0,1));
        values.leftEye*=1-.94*squint;
        values.rightEye*=1-.94*squint;
        const yawn=smooth(clamp((stretch-.22)/.78,0,1));
        values.mouth=Math.max(values.mouth,.83*yawn);
        const delayed=elapsedStretch-.12;
        silkLag=stretchAt===-Infinity?0:stretch-smooth(clamp(delayed/1.15,0,1))*
          smooth(clamp((stretchDuration-delayed)/1.2,0,1));
        const elapsedWave = t - waveAt;
        if (dragging) {
          waveAt = -Infinity;
          greeting = Math.max(0, greeting - 3 * dt);
        } else if (waveAt === -Infinity) {
          greeting = Math.max(0, greeting - 3 * dt);
        } else {
          greeting = smooth(clamp(elapsedWave / .74, 0, 1)) *
            smooth(clamp((2.35 - elapsedWave) / .69, 0, 1));
          flick = Math.sin((elapsedWave - .45) * Math.PI * 3.6);
        }
        const leanIn=Math.sin(Math.PI*bendPose);
        values.y-=6*leanIn;
        values.z += 5 * greeting;
        values.body += 2 * greeting;
        moveHands(t, dt, held, flight, dragLean, sleep, petting);
        if(!seatPhase) poseGreeting?.(greeting,flick);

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
      // Split the native triangles once. All parts share seam vertices and UVs,
      // so there is no second copy of the shoulder under the moving fabric.
      function splitSleeves() {
        const index = drawables.ids.indexOf('ArtMeshTopwear');
        if (!desktop || hands.length !== 2 || index < 0) return;
        const vertices = core.getDrawableVertices(index);
        const indices = core.getDrawableVertexIndices(index);
        const parts = { body: [] };
        const arms = hands.map(hand => {
          const name = hand.side < 0 ? 'R' : 'L';
          const joints = ['arm','sleeve','cuff'].map(type => {
            const id = type + name;
            parts[id] = [];
            return { id, offset: 0, speed: 0 };
          });
          return { hand, joints, points: [] };
        });
        const points = [];
        for (let i = 0; i < vertices.length; i += 2) {
          const px = CanvasOriginX + vertices[i] * PixelsPerUnit;
          const y = CanvasOriginY - vertices[i+1] * PixelsPerUnit;
          const x = Math.abs(px - 486);
          const arm = arms[px < 486 ? 0 : 1];
          // Stay outside the bodice and taper into the lining below the cuff.
          const inner = 78 + .56 * Math.max(0, y - 402);
          const edge = fade(x, inner, inner + 34) * (1 - fade(x, 310, 352));
          const gain = edge * fade(y, 317, 402) * (1 - fade(y, 643, 713));
          const sleeve = fade(y, 370, 484);
          const cuff = fade(y, 530, 612);
          if (gain > 0) arm.points.push({ i, gain, sleeve, cuff });
          points.push({ arm, x, y, inner, px });
        }
        // Neutral outline in the 1.5x torso review viewport (origin 175,280).
        // Each row gives y, left and right limits. Keep the shoulder and cuff lace.
        const outline = [
          [99,269,667],[110,277,658],[127,269,670],[132,262,674],
          [149,260,676],[167,232,700],[174,228,707],[190,212,719],
          [201,226,705],[205,250,684],[242,234,699],[280,215,720],
          [296,197,735],[326,181,754],[338,171,763],
          // Follow the inked edge down the bell sleeves, around the curved
          // lining and back out along the lower gold trim.
          [355,152,779],[385,120,810],[415,88,839],[441,61,865],
          [463,38,887],[480,23,903],[493,12,913],[505,5,919],
          [516,1,923],[529,-1,925],[538,0,925],[548,3,922],
          [557,9,917],[561,6,914],[578,-10,931],[603,-32,955],
          [620,-47,969],[642,-80,996],
        ];
        const uv = Array.from(core.getDrawableVertexUvs(index));
        const cuts = [];
        // New edge points interpolate the original animated vertices, including
        // any earlier intersections. No per-frame mask or extra draw pass.
        function clip(poly, distance) {
          const out = [];
          let a = poly[poly.length-1];
          for (const b of poly) {
            const da = distance(a), db = distance(b);
            if ((da < 0) !== (db < 0)) {
              const f = da / (da-db), id = uv.length / 2;
              const mix = (x,y) => x + f*(y-x);
              cuts.push([a.id*2,b.id*2,f]);
              for (let j=0;j<2;j++) uv.push(mix(uv[a.id*2+j],uv[b.id*2+j]));
              out.push({ id, x:mix(a.x,b.x), y:mix(a.y,b.y) });
            }
            if (db >= 0) out.push(b);
            a = b;
          }
          return out;
        }
        function trim(batch, a,b,c) {
          const tri = [a,b,c].map(id => ({ id, x:(points[id].px-175)*1.5, y:(points[id].y-280)*1.5 }));
          const lo = Math.min(...tri.map(p=>p.y)), hi = Math.max(...tri.map(p=>p.y));
          const top = outline[0][0], bottomEdge = outline[outline.length-1][0];
          if (hi <= top || lo >= bottomEdge || tri.every(p=>p.x>280 && p.x<655)) {
            batch.push(a,b,c);
            return;
          }
          function emit(poly) {
            for (let k=2;k<poly.length;k++) batch.push(poly[0].id,poly[k-1].id,poly[k].id);
          }
          if (lo < top) emit(clip(tri,p=>top-p.y));
          if (hi > bottomEdge) emit(clip(tri,p=>p.y-bottomEdge));
          for (let k=1;k<outline.length;k++) {
            const [y,l,r] = outline[k-1], [bottom,L,R] = outline[k];
            if (lo>=bottom || hi<=y) continue;
            let poly = clip(clip(tri,p=>p.y-y),p=>bottom-p.y);
            poly = clip(poly,p=>p.x-l-(L-l)*(p.y-y)/(bottom-y));
            emit(clip(poly,p=>r+(R-r)*(p.y-y)/(bottom-y)-p.x));
          }
        }
        for (let i = 0; i < indices.length; i += 3) {
          const [a,b,c] = [indices[i],indices[i+1],indices[i+2]];
          const p = points[a], q = points[b], r = points[c];
          const y = (p.y + q.y + r.y) / 3;
          const x = (p.x + q.x + r.x) / 3;
          const inside = x > (p.inner + q.inner + r.inner) / 3 && x < 344 && y > 317 && y < 675;
          const id = inside ? p.arm.joints[y < 408 ? 0 : y < 563 ? 1 : 2].id : 'body';
          trim(parts[id],a,b,c);
        }

        // Split the robe using its two long seams in the model's rest space.
        const seam=[[340,405,568],[407,405,568],[480,390,584],[530,374,600],
          [610,321,646],[660,294,671],[750,248,719],[860,194,775],[945,141,823],[953,136,828],[962,102,862],[1000,73,894]];
        const panels=[[],[],[]];
        const rest=points.map(({px,y})=>[px,y]);
        function syncCuts(){
          while(rest.length<points.length+cuts.length){
            const [a,b,f]=cuts[rest.length-points.length],p=rest[a/2],q=rest[b/2];
            rest.push([p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f]);
          }
        }
        syncCuts();
        function fan(out,p){for(let i=2;i<p.length;i++)out.push(p[0].id,p[i-1].id,p[i].id)}
        for(const list of Object.values(parts))for(let k=0;k<list.length;k+=3){
          const tri=list.slice(k,k+3).map(id=>({id,x:rest[id][0],y:rest[id][1]}));
          const min=Math.min(...tri.map(p=>p.y)),max=Math.max(...tri.map(p=>p.y));
          if(max<=340||min>=1000||tri.every(p=>p.x>406&&p.x<567)){fan(panels[0],tri);continue}
          if(min<340)fan(panels[0],clip(tri,p=>340-p.y));
          if(max>1000)fan(panels[0],clip(tri,p=>p.y-1000));
          for(let i=1;i<seam.length;i++){
            const [y,l,r]=seam[i-1],[Y,L,R]=seam[i];
            if(max<=y||min>=Y)continue;
            const strip=clip(clip(tri,p=>p.y-y),p=>Y-p.y);
            const left=p=>p.x-l-(L-l)*(p.y-y)/(Y-y);
            const right=p=>r+(R-r)*(p.y-y)/(Y-y)-p.x;
            fan(panels[0],clip(clip(strip,left),right));
            fan(panels[1],clip(strip,p=>-left(p)));
            fan(panels[2],clip(strip,p=>-right(p)));
          }
        }
        syncCuts();
        const batches=panels.map(list=>new Uint16Array(list));
        // Shoulder stays on the original rig. Interpolate both edges of the hanging silk.
        const rows=[
            [360,330,405,330,360,405,360],
            [430,320,405,314,425,400,434],
            [510,280,374,265,396,371,492],
            [575,210,350,233,369,343,527],
            [620,178,315,215,358,320,548],
            [665,160,288,195,428,292,569],
            [755,97,246,189,506,248,596],
            [860,104,194,192,571,242,647],
            [960,140,145,220,669,229,669]];
        const lifting=Array.from(new Set(panels[1]),id=>{
          const [x,y]=rest[id];
          const w=fade(y,396,650)*(1-.42*fade(y,675,970));
          let k=1;
          while(k<rows.length-1&&rows[k][0]<y)k++;
          const a=rows[k-1], b=rows[k], t=clamp((y-a[0])/(b[0]-a[0]),0,1);
          const at=i=>a[i]+t*(b[i]-a[i]);
          const u=clamp((x-at(1))/(at(2)-at(1)),-.15,1.15);
          const m=fade(y,395,480);
          return [id*2,w,fade(y,570,740),m*(at(3)+(at(5)-at(3))*u-x),m*(at(4)+(at(6)-at(4))*u-y)];
        });
        // Share the shoulder rotation with the wrist, letting the loose hem hang vertically.
        const spread=panels.map((ids,i)=>Array.from(new Set(ids),id=>{
          const [x,y]=rest[id];
          const side=x<486?-1:1;
          const w=fade(y,308,373)*(i?1:fade(Math.abs(x-486),61,81)*(1-fade(y,340,384)));
          // Across the sleeve, the upper seam rests on the arm and the inner edge hangs free.
          const inward=side*(486-x);
          const across=fade(inward+103+.435*(y-319),-5,88);
          const span=fade(y,390,543)*(1-fade(y,542,790));
          const drape=i?span*(3+78*across):0;
          // Keep the lining under the gold edge as the cuff opens.
          const hem=fade(y,635,750);
          const fold=13*Math.sin(clamp((y-677)/315,0,1)*Math.PI);
          const hemShift=hem*(fold-33+19*(1-across)*Math.exp(-(((y-807)/44)**2)));
          const innerFold=fade(inward+103+.435*(y-319),10,71)
            *fade(y,552,657)*(1-fade(y,664,827));
          return [id*2,x-(486+side*shoulderX),y-shoulderY,w,fade(y,600,795),side,drape,across,innerFold,hemShift,across*fade(y,527,642)*(1-fade(y,655,747))];
        }));
        const raised=new Float32Array(uv.length);
        const renderer = internal.renderer;
        const positions = new Float32Array(uv.length), uvs = new Float32Array(uv);
        const draw = renderer.drawMesh;
        renderer.drawMesh = function(texture, count, size, faces, coords, ...rest) {
          if (faces !== indices) return draw.call(this, texture, count, size, faces, coords, ...rest);
          positions.set(coords);
          let j = coords.length;
          for (const [a,b,f] of cuts) {
            positions[j++] = coordsAt(a,b,f);
            positions[j++] = coordsAt(a+1,b+1,f);
          }
          function coordsAt(a,b,f) { return positions[a]+f*(positions[b]-positions[a]); }


          for(const [i,batch] of batches.entries()){

            const args=rest.slice(1);


            let pos=positions;
            if(stretch>0){
              raised.set(positions);
              const a=armAngle(-1), c=Math.cos(a)-1, sine=Math.sin(a);
              for(const [k,x,y,w,tail,side,drape,across,innerFold,hemShift,lining] of spread[i]){
                const sn=-side*sine;
                const dx=(c*x-sn*y)*(1-tail)+side*((47-20*across)*tail-.21*drape-38*lining-66*innerFold)*stretch;
                const dy=(sn*x+c*y)*(1-tail)+(drape-136*tail)*stretch
                  +silkLag*(tail*65+drape*.24)*stretch;
                raised[k]+=w*(dx+side*hemShift*stretch)/PixelsPerUnit;
                raised[k+1]-=w*(dy-22*stretch*smooth(clamp((y-565)/75,0,1)))/PixelsPerUnit;
              }
              pos=raised;
            }else if(i===1 && greeting>0){
              raised.set(positions);
              const f=startLift(greeting);
              const g=clamp((greeting-.445)/.555,0,1);
              for(const [k,w,tail,dx,dy] of lifting){
                raised[k]+=(dx*g-w*f*(1-g)*(40+22*(1-f)-tail*62))/PixelsPerUnit;
                raised[k+1]-=(dy*g-w*f*(1-g)*(92+tail*18))/PixelsPerUnit;
              }
              pos=raised;
            }
            draw.call(this,texture,batch.length,pos.length/2,batch,pos,uvs,...args);
          }
        };
        debug.sleeves=batches.map(b=>b.length/3);
        return (time, dt, gust) => {

          for (const { hand, joints, points } of arms) {
            const { side, mesh, frame } = hand;
            const swing = side * (2.5 * Math.sin(time * 1.85 + side * .55) * (1 - sleep)
              + 32 * hand.angle) - 8 * dragLean + 4 * gust;
            for (let j = 0; j < 3; j++) {
              const joint = joints[j];
              const lift = side < 0 ? greeting * swing : 0;
              const target = (clamp(swing, -14, 14) - lift) * [.14,.53,1][j];
              const k = 16 - 3 * j;
              joint.speed += (k*k*(target - joint.offset) - 1.65*k*joint.speed) * dt;
              joint.offset += joint.speed * dt;
            }
            const [arm, sleeve, cuff] = joints;
            for (const p of points) {
              const dx = p.gain * (arm.offset * (1-p.sleeve) +
                sleeve.offset * (p.sleeve-p.cuff) + cuff.offset * p.cuff) / PixelsPerUnit;
              vertices[p.i] += dx;
              vertices[p.i+1] += side * dx * .48;
            }
            const f=side<0?startLift(greeting):0;
            const pivot=side<0?90:14;
            mesh.pivot.set(pivot,12);
            const a=armAngle(side);
            mesh.rotation=1.31*f+a;
            if(side<0) mesh.tint=0xffffff;
            mesh.position.set(frame.x+pivot+cuff.offset-f*(1+22*(1-f)),frame.y+12-side*cuff.offset*.48-f*(123+9*(1-f)));
            if(stretch){
              const x=frame.x+pivot-(486+side*shoulderX), y=frame.y+12-shoulderY;
              mesh.x+=(Math.cos(a)-1)*x-Math.sin(a)*y;
              mesh.y+=Math.sin(a)*x+(Math.cos(a)-1)*y;
            }
          }
        };
      }
      const moveSleeves = splitSleeves();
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
      // Move skin and costume together before interpolating the cut sleeve seams.
      const shoulders=Array.from(drawables.ids).flatMap((id,index)=>{
        if(!/^ArtMesh(Image|Face)/.test(id)) return [];
        const verts=drawables.vertexPositions[index], weights=[];
        for(let i=0;i<verts.length;i+=2){
          const x=CanvasOriginX+verts[i]*PixelsPerUnit-486;
          const y=CanvasOriginY-verts[i+1]*PixelsPerUnit;
          const w=fade(Math.abs(x),68,112)*fade(y,308,373)*(1-fade(y,393,450));
          if(w>0) weights.push([i,x-Math.sign(x)*shoulderX,y-shoulderY,w,Math.sign(x)]);
        }
        return weights.length?[{index,weights}]:[];
      });
      const springs = {
        hair: { offset: 0, velocity: 0, stiffness: 94, damping: 9 },
        ribbon: { offset: 0, velocity: 0, stiffness: 65, damping: 6 },
        chestBow: { offset: 0, velocity: 0, stiffness: 110, damping: 9 },
        skirt: { offset: 0, velocity: 0, stiffness: 39, damping: 6.5 },
      };
      let lastTime = now();
      let lastX = x;
      const seatCloth=drawables.ids.indexOf('ArtMeshTopwear');
      const originalUpdate = core.update.bind(core);
      core.update = () => {
        originalUpdate();
        if(hat?.visible) hat.follow();
        const time = now();
        const dt = clamp(time - lastTime, 1 / 240, 1 / 30);
        const turn = clamp((x - lastX) / dt, -7, 7);
        lastTime = time;
        lastX = x;
        const elapsed = time - fabricAt;
        const gust = elapsed < 2.6 ? Math.sin(elapsed * 6) * Math.sin(Math.PI * elapsed / 2.6) : 0;
        if(stretch>0){
          const a=armAngle(-1), c=Math.cos(a)-1, sine=Math.sin(a);
          for(const {index,weights} of shoulders){
            const verts=drawables.vertexPositions[index];
            for(const [i,x,y,w,side] of weights){
              verts[i]+=w*(c*x+side*sine*y)/PixelsPerUnit;
              verts[i+1]-=w*(c*y-side*sine*x)/PixelsPerUnit;
            }
          }
        }
        moveSleeves?.(time, dt, gust);
        if(bendPose>0 && limbs.visible && seatCloth>=0){
          const cloth=drawables.vertexPositions[seatCloth];
          for(let i=0;i<cloth.length;i+=2){
            const x=CanvasOriginX+cloth[i]*PixelsPerUnit-486;
            const y=CanvasOriginY-cloth[i+1]*PixelsPerUnit;
            const outer=fade(Math.abs(x),105,255);
            const arm=outer*fade(y,370,610)*(1-fade(y,665,805));
            cloth[i]-=Math.sign(x)*24*seatReach()*arm/PixelsPerUnit;
            cloth[i]+=x*.07*fade(y,520,825)*bendPose/PixelsPerUnit;
            const drape=seat.fold(y)*(1-.83*outer)+outer*140*fade(y,690,1270)+125*(1-outer)*fade(y,830,1300);
            cloth[i+1]+=drape*bendPose/PixelsPerUnit;
          }
        }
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
          if(type==='chestBow' && document.body.dataset.neckBow==='false') continue;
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
    if(desktop && window.makeMikaSeat){
      seat=window.makeMikaSeat();
      document.addEventListener('mika-stockings',seat.updateStockings);
      seat.attach(limbs).catch(error=>console.warn('Seat detail unavailable',error));
      app.ticker.add(updateSeat,null,PIXI.UPDATE_PRIORITY.HIGH);
      for(const id of ['sit','stand']){
        button(id).disabled=false;
        button(id).addEventListener('click',()=>poseSeated(id==='sit'));
      }
    }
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









