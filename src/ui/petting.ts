import { loadPetHand, type PetHand } from "./pet-hand.ts";
import { StrokeResponse, smooth } from "./stroke-response.ts";
import { PetTail } from "./tail.ts";
import { createCoatSurface } from "./coat-surface.ts";

type Rect = { x: number; y: number; w: number; h: number };
export class PettingScene {
  photo = new Image();
  private look = "";
  private handSurface?:PetHand;
  get hasHand(){return !!this.handSurface;}
  private pads=new Float32Array(20);
  private shortcut:"back"|"tail"|null=null;
  private keyAge=0;
  private tailStart={x:0,y:0};
  beginKey(which:"back"|"tail"){
    if(this.shortcut)return;
    this.shortcut=which;this.keyAge=0;
    if(which==="tail" && this.tail)this.tailStart={...this.tail.nodes[5]};
  }
  endKey(){
    if(this.shortcut)this.release();
  }
  private tail?:PetTail;
  private surface: ReturnType<typeof createCoatSurface> = null;
  private outline:{x:number;y:number}[]=[];
  private pixels?: Uint8ClampedArray;
  private rect: Rect = { x:0,y:0,w:0,h:0 };
  private response=new StrokeResponse();
  private withdrawal=1;
  private origin={x:.5,y:.5};
  private animal=document.createElement("canvas");
  private target = {x:.5,y:.5,strength:0};
  private palm = {x:.5,y:.5};
  private lean = 0;
  private opacity = 0;
  private lastFrame = 0;

  private previousContact?: {x:number;y:number;tail:boolean};
  private strokedDistance=0;

  constructor(private readonly onStroke:(zone:"back"|"tail")=>void) {
    void loadPetHand().then(hands=>{this.handSurface=hands;}).catch(error=>console.error("Hand assets failed to load",error));
  }

  select(look:string) {
    if (this.look===look) return;
    this.look=look;
    this.handSurface?.reset();
    this.release();
    this.opacity=0;
    this.response=new StrokeResponse();
    this.tail=new PetTail(look);
    this.pixels=undefined;this.outline=[];
    const photo=this.photo=new Image();
    photo.onload = () => {
      if(this.photo!==photo) return;
      this.surface ??= createCoatSurface(photo);
      const mask = document.createElement("canvas");
      mask.width = 192;
      mask.height = 128;
      const g = mask.getContext("2d")!;
      g.drawImage(this.photo,0,0,192,128);
      this.target={x:.4,y:.555,strength:.90};
      this.palm={x:.4,y:.555};this.response.altitude=0;this.response.pressure=.90;
      this.pixels = g.getImageData(0,0,192,128).data;
      for(let row=1;row<127;row++) for(let col=1;col<191;col++){
        const i=(row*192+col)*4+3;
        if(this.pixels[i]>96 && [4,-4,768,-768].some(d=>this.pixels![i+d]<=96))
          this.outline.push({x:(col+.5)/192,y:(row+.5)/128});
      }
    };
    photo.src=import.meta.env.BASE_URL+"overhead/tails/"+look+"-body.webp";
  }

  point(x:number,y:number,touch=false) {
    if(touch)y-=Math.min(62,this.rect.h*.215)+40;
    const u=(x-this.rect.x)/this.rect.w, v=(y-this.rect.y)/this.rect.h;
    if(this.onCoat(u,v) || this.tail?.hit(u,v*this.rect.h/this.rect.w) ||
       (this.tail?.held && u<=1.1 && u>=0 && v>0 && v<1)) return {x:u,y:v};
    if(u<0||u>1||v<0||v>1)return null;
    const w=this.rect.w,holding=this.target.strength>0;
    const reach=holding?Math.min(72,Math.max(34,w*.087)):Math.min(44,Math.max(21,w*.05));
    const above=holding?Math.min(149,Math.max(58,w*.17)):Math.min(112,Math.max(43,w*.125));
    let nearest=null,best=1;
    for(const edge of this.outline){
      const dx=(u-edge.x)*w/reach,dy=(v-edge.y)*this.rect.h/(v<edge.y?above:reach);
      const score=dx*dx+dy*dy;
      if(score<best){best=score;nearest=edge;}
    }
    return nearest;
  }

  private onCoat=(u:number,v:number)=>{
    if (!(u>=0 && u<1 && v>=0 && v<1) || !this.pixels) return false;
    return this.pixels[(Math.floor(v*128)*192+Math.floor(u*192))*4+3]>96;
  }

  touch(x:number,y:number,strength:number) {
    if(!this.target.strength){
      this.palm={x,y};
      this.response.altitude=.77;
      this.response.pressure=0;
    }
    this.withdrawal=0;
    this.tail?.touch(x,y*this.rect.h/this.rect.w,strength);
    this.target={x,y,strength};
    const tail=!!this.tail?.held;
    const previous=this.previousContact;
    if(previous && previous.tail===tail){
      const distance=Math.hypot(x-previous.x,(y-previous.y)*this.rect.h/this.rect.w);
      if(distance>.20)this.strokedDistance=0;
      else this.strokedDistance+=distance;
    }else this.strokedDistance=0;
    this.previousContact={x,y,tail};
    if(this.strokedDistance>=(tail?.055:.16)){
      this.strokedDistance=0;
      this.onStroke(tail?"tail":"back");
    }

  }

  release() {
    this.previousContact=undefined;this.strokedDistance=0;
    this.shortcut=null;
    if(this.target.strength){ this.origin={...this.palm};this.withdrawal=0; }
    this.target.strength=0;this.tail?.release();
  }

  draw(g:CanvasRenderingContext2D,area:Rect,frameBottom:number,size:number,time:number,voice:number) {
    if (!this.photo.naturalWidth) return;
    const aspect=this.photo.width/this.photo.height;
    const w=Math.min(area.w*.99,area.h*.91*aspect)*(.93+.07*size);
    if (w<2) return;
    const h=w/aspect, x=area.x+(area.w-w)/2-w*.055, y=Math.max(area.y, frameBottom-h-w*.14);
    this.rect={x,y,w,h};
    const now=performance.now();
    const dt=Math.min(.08,(now-this.lastFrame)/1000);
    this.lastFrame=now;

    if(this.shortcut){
      this.keyAge+=dt;
      if(this.shortcut==="back"){
        this.touch(.235+.20*(1-Math.cos(this.keyAge*1.7)),.55+.046*Math.sin(this.keyAge*1.7),.90);
      }else if(this.tail){
        const root=this.tail.nodes[0], start=this.tailStart;
        const reach=this.tail.length+.034;
        const t=smooth(0,2.55,this.keyAge);
        this.touch(start.x+(root.x+.923*reach-start.x)*t,
          (start.y+(root.y+.385*reach-start.y)*t)*aspect,.90);
        if(this.keyAge>2.68)this.release();
      }
    }
    const active=this.target.strength>0;
    this.response.hand(this.target.x,this.target.y,this.target.strength,dt);
    this.lean=this.response.pressure;
    if(!active)this.withdrawal=Math.min(1,this.withdrawal+dt/(time===0?.18:.34));
    const withdraw=smooth(0,1,this.withdrawal);
    this.opacity=active?1:1-withdraw;
    this.tail?.step(dt,time);
    const seat=this.tail?.contact;
    const followGrip=1-Math.exp(-dt/.061);
    this.palm.x+=((active?(seat?.x??this.target.x):this.origin.x+.026*withdraw)-this.palm.x)*followGrip;
    const travelY=active?(seat?seat.y*aspect:this.target.y):this.origin.y+(1.36-this.origin.y)*withdraw;
    this.palm.y+=(travelY-this.palm.y)*followGrip;
    const {vx,vy,altitude,tuck}=this.response;
    const motionX=Math.tanh(4.6*vx),motionY=Math.tanh(3.9*vy);
    const baseW=area.w*.831;
    const localX=x-area.x, localY=y-area.y;
    const point={u:this.palm.x,v:this.palm.y};
    const stageX=localX+w*point.u,stageY=localY+h*point.v;
    const grip=seat?{u:seat.x,v:seat.y*aspect,tx:Math.cos(seat.angle),ty:Math.sin(seat.angle),
      feltRadius:seat.diameter/2,upperFur:seat.diameter/2,amount:seat.amount,slide:seat.slide}:null;
    const pads=this.pads;
    const contacts=this.handSurface?.pose({
      x:localX,y:localY,w,h,width:area.w,height:frameBottom-area.y,
      handWidth:baseW*.895
    },{
      x:stageX,y:stageY,dt:Math.max(.001,dt),pressure:this.lean,
      altitude,tuck,
      angle:.45*smooth(.75,.94,stageX/area.w)+.17*motionX-.058*motionY,
    },grip);
    let palmX=point.u,palmY=point.v;
    if(contacts){
      // The coat model stores thumb first; the hand renderer lists it last.
      for(const [i,index] of [4,0,1,2,3].entries()){
        const c=contacts[index],k=i*4;
        pads[k]=(c.x-localX)/w;pads[k+1]=(c.y-localY)/h;
        pads[k+2]=!grip&&this.onCoat(pads[k],pads[k+1])?this.lean*(1-altitude):0;
      }
      palmX=(contacts[5].x-localX)/w;palmY=(contacts[5].y-localY)/h;
    }
    this.response.coat(palmX,palmY,pads,aspect,this.onCoat(palmX,palmY),!!grip,dt);
    g.save();
    // Keep transparent pixels around the silhouette so the page gradient shows through.
    const coat=this.surface?.(time,voice,this.lean,pads,this.photo,this.response,dt,this.look==="grey");
    // Composite before casting the silhouette shadow: the torso cut must never shadow the socket.
    const aw=this.photo.naturalWidth,ah=this.photo.naturalHeight;
    if(this.animal.width!==Math.ceil(aw*1.25)||this.animal.height!==ah){this.animal.width=Math.ceil(aw*1.25);this.animal.height=ah;}
    const layer=this.animal.getContext("2d")!;
    layer.clearRect(0,0,this.animal.width,ah);
    this.tail?.draw(layer,0,0,aw);
    layer.drawImage(coat??this.photo,0,0,aw,ah);
    g.save();
    g.shadowColor="rgba(55,35,20,.29)";
    g.shadowOffsetY=h*.007;g.shadowBlur=w*.003;
    g.drawImage(this.animal,x,y,w*this.animal.width/aw,h);
    g.restore();
    if(this.opacity>.02 && this.handSurface){
      g.translate(area.x,area.y);
      g.beginPath();g.rect(0,0,area.w,frameBottom-area.y);g.clip();
      g.globalAlpha=this.opacity;
      this.handSurface.draw(g);
    }
    g.restore();
  }
}
