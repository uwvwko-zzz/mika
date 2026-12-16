// Coordinates are in the original standing mesh, before stage scaling.
window.makeMikaSeat = function(){
  const ramp=(y,a,b)=>Math.max(0,Math.min(1,(y-a)/(b-a)));
  const drop=345;
  // The original seated drawing includes the shadows under the lace.
  // Keep the contact between the two knees, fading only into the moving shins.
  let lace, knees, plain, hosiery;
  let progress=0;
  const ease=(v,a,b)=>{const f=ramp(v,a,b);return f*f*(3-2*f);};
  function updateStockings(){
    if(knees) knees.shader.uniforms.uSampler=document.body.dataset.stockings==='false'?plain:hosiery;
  }
  async function attach(limbs){
    const texture=await PIXI.Texture.fromURL('../limb-parts/Seated.png');
    const canvas=document.createElement('canvas');
    // Prepare the shared fabric and leg atlas once.
    // Feather the fabric borders inside the existing robe.
    canvas.width=420; canvas.height=350;
    const ctx=canvas.getContext('2d');
    ctx.translate(-295,-580);
    ctx.drawImage(texture.baseTexture.resource.source,0,0);
    ctx.globalCompositeOperation='destination-in';
    function edge(gradient,stops){
      for(const [f,a] of stops) gradient.addColorStop(f,'rgba(255,255,255,'+a+')');
      ctx.fillStyle=gradient;
      ctx.fillRect(295,580,420,350);
    }
    edge(ctx.createLinearGradient(0,580,0,930),[[0,0],[.23,0],[.37,1],[.775,1],[.885,0],[1,0]]);
    edge(ctx.createLinearGradient(295,0,715,0),[[0,0],[.06,0],[.215,1],[.785,1],[.94,0],[1,0]]);
    // Split at a row inside the ruffles. Both parts pivot on this seam.
    function slice(y,h){
      const part=document.createElement('canvas');
      part.width=420;part.height=h;
      part.getContext('2d').drawImage(canvas,0,y,420,h,0,0,420,h);
      return PIXI.Texture.from(part);
    }
    // Match the standing dress before slicing so both sides of the seam
    // and both stocking settings use identical fabric colors.
    const image=ctx.getImageData(0,0,420,350), data=image.data;
    for(let i=0;i<data.length;i+=4){
      if(!data[i+3]) continue;
      const r=data[i],g=data[i+1],b=data[i+2];
      const x=(i/4)%420,y=Math.floor(i/1680);
      const underHem=y>=177 && x>85 && x<335;
      const violet=ease(b-r,4,23);
      const gold=ease(r-b,8,25)*ease(g-b,0,9);
      const weight=underHem?violet:1;
      const mid=ease(g,65,138)*(1-ease(g,235,255));
      const satin=(1-violet)*ease(g,182,228)*(1-ease(g,246,255));
      data[i]+=weight*(mid*(6-3*violet+7*gold)+6*satin);
      data[i+1]+=weight*(mid*(7+2*violet+7*gold)+7*satin);
      data[i+2]+=weight*(mid*(4+3*violet+11*gold)+4*satin);
    }
    ctx.putImageData(image,0,0);
    lace=new PIXI.Sprite(slice(0,171));
    lace.pivot.set(210,170);
    // Blend the unstocked knee into the warm calf palette in buildLegBase.
    // Retain contour shadows and gradually match the shin at the join.
    const bare=ctx.getImageData(0,0,420,350);
    for(let y=178;y<310;y++) for(let x=85;x<335;x++){
      const i=4*(420*y+x);
      const red=data[i],green=data[i+1],blue=data[i+2];
      const skin=ease(red-blue,1,14)*ease(red,183,234);
      const light=(green-225)*.76;
      const w=skin*(.45+.45*ease(y,231,292));
      bare.data[i]+=w*(252+.38*light-red);
      bare.data[i+1]+=w*(233+light-green);
      bare.data[i+2]+=w*(229+light-blue);
    }
    ctx.putImageData(bare,0,0);
    plain=slice(170,180);
    // Match the fitted white stocking midtones. Preserve the cool shadow
    // under the hem and leave lavender fabric and gold trim untouched.
    for(let y=178;y<350;y++) for(let x=85;x<335;x++){
      const i=4*(420*y+x);
      const red=data[i],green=data[i+1],blue=data[i+2];
      const w=ease(red-blue,0,13)*ease(red,162,225);
      const light=(green-222)*.58;
      data[i]+=w*(244+light-red);
      data[i+1]+=w*(228+light-green);
      data[i+2]+=w*(229+light-blue);
    }
    ctx.putImageData(image,0,0);
    hosiery=slice(170,180);
    // Feather the moving edge in texture space, without a render target.
    const reveal={uSampler:hosiery,front:0};
    const shader=PIXI.Shader.from(
      'attribute vec2 aVertexPosition, aTextureCoord; uniform mat3 projectionMatrix,translationMatrix; varying vec2 tex; void main(){tex=aTextureCoord;gl_Position=vec4((projectionMatrix*translationMatrix*vec3(aVertexPosition,1.)).xy,0.,1.);}',
      'varying vec2 tex; uniform sampler2D uSampler; uniform float front; void main(){float edge=tex.y+0.19*abs(tex.x-.5);gl_FragColor=texture2D(uSampler,tex)*(1.-smoothstep(front-.36,front,edge));}',reveal);
    knees=new PIXI.Mesh(new PIXI.PlaneGeometry(420,180,2,2),shader);
    knees.pivot.set(210,0);
    updateStockings();
    limbs.addChild(knees,lace);
    pose(progress);
  }
  function pose(p){
    progress=p;
    if(!lace) return;
    const lift=ease(p,.24,.96), bend=ease(p,.43,.95);
    const seam=828-145*p-57*lift;
    lace.position.set(482,seam);
    knees.position.set(482,seam);
    lace.scale.set(.86+.11*lift,.46+.44*lift);
    knees.scale.set(lace.scale.x,.9);
    lace.alpha=ease(p,.26,.52);
    knees.shader.uniforms.front=.48*ease(p,.26,.52)+.85*bend;
    lace.visible=knees.visible=lace.alpha>0;
  }
  return {
    attach,pose,drop,updateStockings,
    fold(y){return 145*ramp(y,550,830);},
    leg(side,t,p,sleep,held){
      const f=ramp(p,.74,1);
      const beat=Math.sin(t*3.7+.24*Math.sin(t*1.41));
      const swing=side*f*f*(3-2*f)*(1-sleep)*(1-.8*held)*beat;
      // Flex in depth while lowering, then alternate between a hanging
      // shin and a forward kick. Keep the foot rigid below the ankle.
      const pitch=.19*Math.sin(Math.PI*p)+p*(side<0?.40:.27)+swing*.29;
      const roll=side*(.05*Math.sin(Math.PI*p)*(1-ease(p,.32,.65))-.012*p-.036*swing)+.028*p;
      return {cos:Math.cos(roll),sin:Math.sin(roll),depth:Math.cos(pitch),
        kneeX:side*(6*Math.sin(Math.PI*p)*(1-ease(p,.32,.68))-10*ease(p,.30,.75)),kneeY:1030-drop*p,
        toe:.065*swing*side};
    }
  };
};
