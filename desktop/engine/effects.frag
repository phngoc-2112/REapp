#version 330
uniform sampler2D picture;
uniform int mode;
uniform float strength,clockTime,direction;
in vec2 uv;
out vec4 color;
vec3 readAt(vec2 p){
 vec2 mirror=1.0-abs(mod(p*0.5+0.5,2.0)-1.0);
 return texture(picture,mirror).rgb;
}
void main(){
 vec2 p=uv*2.0-1.0;
 float s=strength;
 if(mode==1 || mode==2) p*=1.0+s*dot(p,p)*(mode==1?0.24:-0.16);
 if(mode==3) p.x+=sin(p.y*12.0+clockTime*4.0+direction)*s*0.08;
 if(mode==4){
  float a=abs(mod(atan(p.y,p.x)+direction,1.04719755)-0.52359877);
  p=mix(p,length(p)*vec2(cos(a),sin(a)),s);
 }
 vec3 result=readAt(p);
 if(mode==5){
  for(int j=1;j<6;j++)result+=readAt(p/(1.0+0.04*s*float(j)));
  result/=6.0;
 }
 if(mode==6){
  result.r=readAt(p/(1.0-0.035*s)).r;
  result.b=readAt(p/(1.0+0.045*s)).b;
 }
 color=vec4(result,1.0);
}

