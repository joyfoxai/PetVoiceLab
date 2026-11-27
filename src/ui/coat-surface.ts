import type { StrokeResponse } from "./stroke-response.ts";
// Each contact leaves a short-lived displacement in the coat. Coordinates are in photo space.
const vertex = `
attribute vec2 uv;
uniform vec3 motion;
uniform vec4 tissue;
uniform vec4 patchAxis;
uniform vec4 shear;
uniform vec2 patchSize;
attribute vec4 fibre;
uniform vec4 pads[5];
varying vec2 tex;
varying float nap;
float influence(vec2 d, vec2 radius) {
  vec2 r = d / radius;
  return exp(-dot(r,r));
}
void main() {
  tex = uv;
  vec2 offset = vec2(0.);
  nap = 0.;
  vec2 delta=uv-patchAxis.xy;
  vec2 planar=delta*vec2(1.,480./760.);
  vec2 axis=patchAxis.zw;
  vec2 local=vec2(dot(planar,axis),dot(planar,vec2(-axis.y,axis.x)));
  float footprint=influence(local,patchSize+vec2(.045,.018));
  float broad=influence(local,vec2(.162,.136));
  float fingers=0.;
  for(int j=0;j<5;j++){
    vec2 d=(uv-pads[j].xy)*vec2(1.,480./760.);
    fingers=max(fingers,influence(d,vec2(.023))*pads[j].z);
  }
  float bank=tissue.w*influence(vec2(dot(planar,shear.zw)-.068,dot(planar,vec2(-shear.w,shear.z))),vec2(.040,patchSize.y+.020));
  float compressed=.65*footprint+.35*fingers;
  float shoulder=broad*(1.-compressed);
  offset=shear.xy*(.80*footprint+.24*fingers+.47*bank)+compressed*tissue.x*(vec2(-.003,.042)-vec2(.15,.21)*delta)
      +broad*vec2(.003*tissue.z,.009*tissue.y-.014*tissue.z)+shoulder*tissue.y*vec2(.11,.10)*delta+fibre.xy;
  float light=clamp(dot(planar,vec2(-.80,-.60))/.078,-1.1,1.1);
  nap=tissue.x*(footprint*(-.15-.29*light)-.072*fingers+shoulder*.105*light+bank*(.23+.16*light)) + fibre.z*.20+fibre.w*.14;
  float back = influence(uv-vec2(.65,.43),vec2(.26,.42));
  float face = influence(uv-vec2(.28,.39),vec2(.17,.28));
  offset.y -= back*.009*(sin(motion.x*1.66-.22)+.115*sin(motion.x*3.32-.51)) + face*(.025*motion.y+.018*motion.z);
  offset*=1.-smoothstep(.65,.72,uv.x);
  gl_Position=vec4((uv+offset)*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}`;
const fragment = `
precision mediump float;
uniform sampler2D coat;
varying vec2 tex;
varying float nap;
void main() {
  vec4 c = texture2D(coat,tex);
  float light = clamp(nap,-.7,.7);
  gl_FragColor=vec4(c.rgb*(1.+light*.27),c.a);
}`;

export function createCoatSurface(image: HTMLImageElement) {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl", { alpha:true, premultipliedAlpha:false, depth:false, antialias:false });
  if (!gl) return null;
  const program = gl.createProgram()!;
  for (const [kind, source] of [[gl.VERTEX_SHADER, vertex],[gl.FRAGMENT_SHADER, fragment]] as const) {
    const shader = gl.createShader(kind)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      console.warn(gl.getShaderInfoLog(shader));
      return null;
    }
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);
  const coords:number[]=[],indices:number[]=[];
  for(let row=0;row<=72;row++) for(let col=0;col<=96;col++){
    coords.push(col/96,row/72);
    const n=row*97+col;
    if(row<72&&col<96)indices.push(n,n+1,n+97,n+1,n+98,n+97);
  }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(coords),gl.STATIC_DRAW);
  const uv=gl.getAttribLocation(program,"uv");
  gl.enableVertexAttribArray(uv);gl.vertexAttribPointer(uv,2,gl.FLOAT,false,0,0);
  const memory=new Float32Array(97*73*4);
  gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());gl.bufferData(gl.ARRAY_BUFFER,memory,gl.DYNAMIC_DRAW);
  const fibre=gl.getAttribLocation(program,"fibre");
  gl.enableVertexAttribArray(fibre);gl.vertexAttribPointer(fibre,4,gl.FLOAT,false,0,0);
  const tissue=gl.getUniformLocation(program,"tissue"),axis=gl.getUniformLocation(program,"patchAxis");
  const shear=gl.getUniformLocation(program,"shear"),size=gl.getUniformLocation(program,"patchSize");
  gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
  for (const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
  const motion=gl.getUniformLocation(program,"motion");
  const padLocation=gl.getUniformLocation(program,"pads[0]");
  canvas.width=image.width;
  canvas.height=image.height;
  gl.viewport(0,0,canvas.width,canvas.height);
  let texture=image;
  return (time:number, voice:number, lean:number, pads:Float32Array, skin=image, state?:StrokeResponse, dt=0, long=false) => {
    if(texture!==skin) {
      texture=skin;memory.fill(0);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,skin);
    }
    gl.uniform4fv(padLocation,pads);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform3f(motion,time,voice,lean);
    if(state){
      gl.uniform4f(tissue,state.load.value,state.bulk.value,state.lift.value,state.glide);
      gl.uniform4f(axis,state.x,state.y,state.axisX,state.axisY);
      gl.uniform2f(size,state.length,state.width);
      gl.uniform4f(shear,state.shearX.value,state.shearY.value,state.dx,state.dy);
      const relax=Math.exp(-dt/(long?.59:.43)),fade=Math.exp(-dt/.84),settle=Math.exp(-dt/(long?1.95:.92));
      const deposit=-Math.expm1(-dt*(13+15*state.glide));
      const grainY=Math.max(-1,Math.min(1,(state.y-.48)*3.5)),len=Math.hypot(.83,grainY);
      const grain=(state.dx*.83+state.dy*grainY)/len;
      const upset=state.load.value*state.glide*Math.max(0,Math.min(1,-1.36*grain+(long?.47:.18)*Math.abs((.83*state.dy-grainY*state.dx)/len)));
      const groom=-Math.expm1(-dt*(20+18*Math.max(0,grain))*state.glide);
      for(let n=0;n<memory.length;n+=4){
        memory[n]*=relax;memory[n+1]*=relax;memory[n+2]*=fade;memory[n+3]*=settle;
        const x=coords[n/2]-state.x,y=(coords[n/2+1]-state.y)*480/760;
        if(!state.held||state.glide<.035||Math.abs(x)>.20||Math.abs(y)>.18)continue;
        const a=(x*state.axisX+y*state.axisY)/(state.length+.020),b=(y*state.axisX-x*state.axisY)/(state.width+.014);
        const mark=Math.exp(-a*a-b*b),mix=deposit*mark,travel=long?.57:.46;
        memory[n]+=(state.shearX.value*travel-memory[n])*mix;
        memory[n+1]+=(state.shearY.value*travel-memory[n+1])*mix;
        memory[n+2]+=(grain*state.glide*state.load.value*1.65-memory[n+2])*mix;
        memory[n+3]+=(upset-memory[n+3])*mark*groom;
      }
      gl.bufferSubData(gl.ARRAY_BUFFER,0,memory);
    }
    gl.drawElements(gl.TRIANGLES,indices.length,gl.UNSIGNED_SHORT,0);
    return canvas;
  };
}
