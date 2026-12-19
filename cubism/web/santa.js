window.makeSantaHat=function(parent,model,drawables,info){
  const canvas=document.createElement('canvas');
  canvas.width=960; canvas.height=750;
  const c=canvas.getContext('2d');
  c.scale(3,3); c.translate(120,130);
  function gradient(x,y,X,Y,...colors){
    const g=c.createLinearGradient(x,y,X,Y);
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color));
    return g;
  }
  function shape(d,fill,line){
    const path=new Path2D(d);
    c.fillStyle=fill;c.fill(path);
    if(line){c.strokeStyle=line;c.lineWidth=1.35;c.stroke(path);}
  }
  c.lineJoin='round';
  shape('M-87 3 Q-74 -53 -22 -80 C28 -109 80 -105 113 -55 Q135 -26 144 20 Q112 22 82 -16 L87 16Z',
    gradient(-55,-81,94,16,'#ffb0ad','#f85262','#dc2548','#a01745','#740e3b'),'#923053');
  shape('M46 -89 Q98 -55 81 -6 Q91 -18 98 -31 Q108 -4 144 20 Q132 -68 46 -89',
    gradient(80,-86,133,4,'#ff8d89','#ee3850','#be2244'));
  shape('M-65 -30 Q-8 -94 43 -89 Q-4 -84 -65 -30','#fff2df66');
  shape('M-40 -11 Q-9 -32 35 -21 Q-7 -26 -40 -11','#88083055');
  const fur=gradient(0,-29,0,26,'#f1e8ff','#fffefd','#fff7ef','#c9bde3');
  c.shadowColor='#50174255';c.shadowBlur=13;c.shadowOffsetY=9;
  shape('M-91 3 Q-91 -10 -72 -14 Q-54 -28 -31 -27 Q-18 -34 4 -30 Q20 -31 36 -24 Q55 -24 70 -12 Q99 -5 96 14 Q99 28 83 31 Q68 33 51 22 Q-5 0 -65 24 Q-93 36 -91 3Z',fur,'#b699be');
  c.shadowColor='transparent';
  // Short, irregular tufts along the curved brim, painted once.
  for(let i=0;i<150;i++){
    const x=-85+175*i/149;
    const y=-9+.0026*x*x;
    const jitter=Math.sin(i*78.23);
    c.fillStyle=i%2?'#fffaf07a':'#eee6ff60';
    c.beginPath();
    c.ellipse(x,y-14+2*jitter,4+1.5*jitter,5+jitter,x*.005,0,Math.PI*2);
    c.fill();
    c.fillStyle='#fffaf688';
    c.beginPath();
    c.ellipse(x,y+13+2*jitter,3,4+jitter,x*.005,0,Math.PI*2);
    c.fill();
  }
  function puff(x,y,size){
    const g=c.createRadialGradient(x-4,y-6,1,x,y,size);
    g.addColorStop(0,'#fff');g.addColorStop(.65,'#fff8f4');g.addColorStop(1,'#d2c6ed');
    c.beginPath();
    for(let i=0;i<=96;i++){
      const a=i*Math.PI/48,r=size*(1+.048*Math.sin(11*a)+.023*Math.cos(19*a));
      c.lineTo(x+r*Math.cos(a),y+r*Math.sin(a));
    }
    c.fillStyle=g;c.fill();c.strokeStyle='#ba94ad';c.lineWidth=1;c.stroke();
  }
  puff(140,22,26);
  c.save();c.translate(-47,-6);c.rotate(.2);
  c.strokeStyle='#d0994d';c.lineWidth=2;
  for(let i=0;i<6;i++){
    c.rotate(Math.PI/3);
    c.stroke(new Path2D('M0 0V-14 M-4 -10 L0 -6 L4 -10'));
  }
  c.restore();
  const hat=new PIXI.Sprite(PIXI.Texture.from(canvas));
  hat.pivot.set(360,390);
  parent.addChild(hat);
  const id=drawables.ids.indexOf('ArtMeshFace');
  const rest=drawables.vertexPositions[id]?.slice();
  let left=0,right=0;
  if(rest) for(let i=0;i<rest.length;i+=2){
    if(rest[i]<rest[left])left=i;
    if(rest[i]>rest[right])right=i;
  }
  hat.follow=()=>{
    const v=drawables.vertexPositions[id],s=model.scale.x;
    let x=505,y=48,a=.16;
    if(rest && right!==left){
      const angle=p=>Math.atan2(p[left+1]-p[right+1],p[right]-p[left]);
      const tilt=angle(v)-angle(rest);
      x+=info.PixelsPerUnit*(v[left]+v[right]-rest[left]-rest[right])/2+112*Math.sin(tilt);
      y-=info.PixelsPerUnit*(v[left+1]+v[right+1]-rest[left+1]-rest[right+1])/2;
      a+=tilt;
    }
    hat.position.set(model.x+x*s,model.y+y*s);
    hat.rotation=a;hat.scale.set(s/3);
    hat.updateTransform();
  };
  return hat;
};
