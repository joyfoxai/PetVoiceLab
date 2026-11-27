// Times are seconds; planar distances use image width. Separate tissue elasticity from fur memory.
export const follow = (dt:number,tau:number)=>-Math.expm1(-dt/tau);
export const clamp = (x:number,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
export const smooth = (lo:number,hi:number,x:number)=>{const t=clamp((x-lo)/(hi-lo));return t*t*(3-2*t);};
class Spring {
  value=0;
  private speed=0;
  constructor(private hz:number,private damping:number){}
  step(target:number,dt:number){
    const count=Math.max(1,Math.ceil(160*dt)),h=dt/count,k=2*Math.PI*this.hz;
    for(let i=0;i<count;i++){
      this.speed+=(k*k*(target-this.value)-2*k*this.damping*this.speed)*h;
      this.value+=this.speed*h;
    }
  }
}
export class StrokeResponse {
  pressure=0; altitude=1; vx=0; vy=0; tuck=0; glide=0; held=0;
  x=.5;y=.5; dx=1;dy=0;axisX=.54;axisY=.84;length=.044;width=.06;
  load=new Spring(4.35,.83); bulk=new Spring(2.65,.90);lift=new Spring(2.75,.87);
  shearX=new Spring(4.9,.81);shearY=new Spring(4.9,.81);
  private previous?:{x:number;y:number};
  hand(x:number,y:number,strength:number,dt:number){
    const touching=strength>0;
    const previous=touching?this.previous:undefined;
    const dx=previous?clamp((x-previous.x)/dt,-1.5,1.5):0;
    const dy=previous?clamp((y-previous.y)/dt,-1.6,1.6):0;
    this.previous=touching?{x,y}:undefined;
    this.pressure+=(strength-this.pressure)*follow(dt,strength>this.pressure?.037:.060);
    this.altitude+=((touching?0:1)-this.altitude)*follow(dt,touching?.055:.076);
    this.vx+=(dx-this.vx)*follow(dt,.057);this.vy+=(dy-this.vy)*follow(dt,.057);
    this.tuck+=(Math.tanh(8.3*(.63*this.vx+.616*.86*this.vy))-this.tuck)*follow(dt,.089);
  }
  coat(x:number,y:number,pads:Float32Array,aspect:number,palmOn:boolean,tail:boolean,dt:number){
    const weights=[.065,.14,.19,.18,.10];
    let total=palmOn?.325:0,sx=x*total,sy=y*total;
    for(let i=0;i<5;i++){
      const k=i*4,w=weights[i]*clamp(pads[k+2]/Math.max(.001,this.pressure));
      sx+=pads[k]*w;sy+=pads[k+1]*w;total+=w;
    }
    const p=this.pressure*(1-this.altitude)*Math.sqrt(total),active=p>.025;
    if(active){
      this.x=sx/total;this.y=sy/total;
      const ax=x-(pads[8]+pads[12])/2,ay=(y-(pads[9]+pads[13])/2)/aspect;
      const span=Math.max(.01,Math.hypot(ax,ay));
      this.axisX=ax/span;this.axisY=ay/span;this.length=clamp(span*.51,.030,.066);
      this.width=clamp(.43*Math.hypot(pads[4]-pads[16],(pads[5]-pads[17])/aspect),.035,.079);
    }
    this.held=active?this.held+dt:0;
    const vx=clamp(this.vx,-.9,.9),vy=clamp(this.vy/aspect,-.9,.9),speed=Math.hypot(vx,vy);
    if(speed>.006){this.dx=vx/speed;this.dy=vy/speed;}
    const moving=active?Math.tanh(6.6*speed):0;
    this.glide+=(moving-this.glide)*follow(dt,active?.071:.13);
    const soft=1-.34*(1-smooth(.19,.32,this.x)), gain=tail?.38:soft;
    this.load.step(gain*(.77*p**.75+.23*smooth(.56,1,p)),dt);
    this.bulk.step(gain*p,dt);this.lift.step(gain*smooth(.19,.78,this.held)*Math.sqrt(p),dt);
    const drag=.040*moving*p*(tail?.16:soft);
    this.shearX.step(drag*this.dx,dt);this.shearY.step(drag*this.dy*aspect,dt);
  }
}
