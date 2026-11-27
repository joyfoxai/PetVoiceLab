// Shared edges keep the coat continuous even around a tight bend.
export class TailRibbon {
  private canvas=document.createElement("canvas");
  private gl=this.canvas.getContext("webgl",{alpha:true,premultipliedAlpha:false,depth:false});
  private current?:HTMLImageElement;
  private vertices=new Float32Array(26*2*4);
  constructor(){
    const gl=this.gl;if(!gl)return;
    const program=gl.createProgram()!;
    for(const [type,code] of [
      [gl.VERTEX_SHADER,"attribute vec4 vertex; varying vec2 uv; void main(){uv=vertex.zw;gl_Position=vec4(vertex.xy*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);}"],
      [gl.FRAGMENT_SHADER,"precision mediump float; varying vec2 uv;uniform sampler2D ribbon;void main(){gl_FragColor=texture2D(ribbon,uv);}"]
    ] as const){
      const shader=gl.createShader(type)!;gl.shaderSource(shader,code);gl.compileShader(shader);gl.attachShader(program,shader);
    }
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)){this.gl=null;return;}
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    const location=gl.getAttribLocation(program,"vertex");
    gl.enableVertexAttribArray(location);gl.vertexAttribPointer(location,4,gl.FLOAT,false,0,0);
    gl.bindTexture(gl.TEXTURE_2D,gl.createTexture());
    for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    this.canvas.width=950;this.canvas.height=480;gl.viewport(0,0,950,480);
  }
  draw(image:HTMLImageElement,nodes:{x:number;y:number}[],widths:number[],radius:number,travel:number[],length:number){
    const gl=this.gl;if(!gl||gl.isContextLost())return null;
    if(this.current!==image){
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      this.current=image;
    }
    for(let i=0;i<nodes.length;i++){
      const p=nodes[i],a=nodes[Math.max(0,i-1)],b=nodes[Math.min(25,i+1)];
      const scale=radius*(widths[Math.min(i,24)])/(Math.hypot(b.x-a.x,b.y-a.y)||1);
      const nx=(a.y-b.y)*scale,ny=(b.x-a.x)*scale;
      const u=Math.min(1,Math.max(0,i/25-travel[Math.min(i,24)]/length));
      this.vertices.set([(p.x-nx)*760/950,(p.y-ny)*760/480,u,0,(p.x+nx)*760/950,(p.y+ny)*760/480,u,1],i*8);
    }
    gl.bufferData(gl.ARRAY_BUFFER,this.vertices,gl.DYNAMIC_DRAW);
    gl.clear(gl.COLOR_BUFFER_BIT);gl.drawArrays(gl.TRIANGLE_STRIP,0,52);
    return this.canvas;
  }
}
