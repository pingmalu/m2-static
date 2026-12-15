"use strict";

// 同一底盘共用关节动画和 AI。型号 id 在选车、随机对手和重赛时保持唯一。
const FAMILIES = ROBOT_TYPE_LIST.slice();
for (const id of FAMILIES) ROBOT_TYPES[id].family = id;

function variant(family, id, name, short, desc, heavy, tuning) {
  const base = ROBOT_TYPES[family];
  const stats = { ...base.stats };
  stats.速度 = clamp(stats.速度 + (heavy ? -1 : 1), 1, 5);
  stats.装甲 = clamp(stats.装甲 + (heavy ? 1 : -1), 1, 5);
  ROBOT_TYPES[id] = {
    ...base, id, name, short, desc, stats, heavy,
    hp: base.hp + (heavy ? 26 : -18), mass: base.mass + (heavy ? 22 : -14),
    accel: base.accel * (heavy ? 0.91 : 1.17), maxSpeed: base.maxSpeed * (heavy ? 0.9 : 1.15),
    turn: base.turn * (heavy ? 0.86 : 1.16), weaponCd: base.weaponCd * (heavy ? 1.22 : 0.82),
    ...tuning,
  };
  ROBOT_NAMES[id] = [name.split(" ")[0]];
  ROBOT_TYPE_LIST.push(id);
}

variant("flipper","kite","雨燕 双叉轻铲","双叉铲","双叉前伸，低抛快充，适合连续追击。",false,{lift:5.8, reach:0.68});
variant("spinner","cross","十字星 四翼转子","四翼盘","短翼转子启动快，擦击后能更快恢复转速。",false,{ringR:0.74, spinUp:3900, retain:0.68});
variant("hammer","stinger","蜂刺 双尖镐","双尖镐","快速落镐，短暂打断敌机。",false,{strike:11, stun:0.54});
variant("crusher","mantis","螳螂 侧抱钳","侧抱钳","短时夹持，快速转向将对手送入陷阱。",false,{clampMax:2.6, bite:3.6});
variant("drum","helix","旋风 螺旋鼓","螺旋鼓","轻鼓快速复转，低角度连续挑击。",false,{lift:4.0, spinUp:4300, retain:0.69});
variant("saw","ember","余烬 热切锯","热切锯","窄锯盘蓄热，命中后持续灼烧。",false,{burn:3.6, strike:9});
variant("rammer","needle","穿云 双轨冲角","双轨冲角","长行程双轨，冲刺间隔更短。",false,{boostCdMul:0.42, thrust:660, reach:0.75});
variant("tesla","halo","光环 扩散线圈","扩散环","大范围干扰，短暂阻断对手动作。",false,{empRange:5.1, stun:0.44});
variant("flipper","atlas","擎天 重型升降台","升降台","宽台高抛，适合贴身反击重型对手。",true,{lift:7.8, arc:0.84});
variant("spinner","orbit","日蚀 环形飞轮","环刃","大直径外环覆盖更远，复转较慢。",true,{ringR:0.92, spinUp:2100, power:1.22});
variant("hammer","anvil","断层 横梁重锤","横梁锤","宽锤重击，命中后长时间震晕。",true,{strike:19, stun:1.02, headWidth:0.55});
variant("crusher","orca","逆戟 装甲巨颚","装甲颚","加固压颚延长夹持，适合拖拽控场。",true,{clampMax:5.2, bite:3.2});
variant("drum","mill","山崩 双轮重鼓","双轮鼓","重型双轮增强抛飞和正面伤害。",true,{lift:5.9, spinUp:2600, power:1.2});
variant("saw","twin","裂谷 双联圆锯","双联锯","双锯扩大落点，瞬间伤害更高。",true,{strike:17, burn:1.6, headWidth:0.46});
variant("rammer","bastion","壁垒 盾式推铲","重盾","宽盾拦截，近距离强力推离。",true,{thrust:1110, arc:0.85});
variant("tesla","storm","雷暴 聚能塔","聚能塔","短距离集中放电，延长瘫痪时间。",true,{empRange:3.1, stun:1.12});

function fitVariant(T, r) {
  const p = r.parts, m = RW_MAT, paint = r.bodyMat;
  function add(parent, geo, mat, x, y, z) {
    const mesh = new T.Mesh(geo, mat);
    mesh.position.set(x,y,z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  }
  const box = (parent,mat,x,y,z,w,h,d) => add(parent,new T.BoxGeometry(w,h,d),mat,x,y,z);
  const hoop = (parent,mat,radius,y) => {
    const mesh = add(parent,new T.TorusGeometry(radius,0.045,6,36),mat,0,y,0);
    mesh.rotation.x = Math.PI / 2;
  };
  switch (r.type.id) {
    case "kite":
      for (const x of [-0.21, 0.21]) box(p.flipper, m.titanium, x, -0.07, 1.38, 0.10, 0.07, 0.48);
      break;
    case "atlas":
      box(p.flipper, paint, 0, 0.09, 0.82, 1.06, 0.07, 0.64);
      box(p.flipper, m.hazard, 0, 0.13, 1.08, 1.04, 0.02, 0.11);
      break;
    case "cross":
      box(p.bar, m.titanium, 0, 0, 0, 0.18, 0.085, 1.18);
      for (const z of [-0.53, 0.53]) box(p.bar, paint, 0, 0, z, 0.34, 0.115, 0.18);
      break;
    case "orbit": {
      const oldBlade = p.bar.getObjectByName("barBlade");
      if (oldBlade) p.bar.remove(oldBlade);
      hoop(p.bar, m.brass, 0.85, 0);
      for (let i = 0; i < 3; i++) box(p.bar, paint, 0, 0, 0, 1.66, 0.06, 0.10).rotation.y = i * Math.PI / 3;
      for (let i = 0; i < 3; i++) {
        const a = i * TAU / 3;
        const lug = box(p.bar, m.blade, Math.cos(a) * 0.85, 0, Math.sin(a) * 0.85, 0.11, 0.11, 0.11);
        lug.rotation.y = -a;
      }
      break;
    }
    case "stinger":
      p.head.scale.x=0.65;
      for (const x of [-0.18,0.18]) box(p.head,m.titanium,x,0,0.08,0.19,0.14,0.65).rotation.y=x;
      break;
    case "anvil":
      box(p.head,paint,0,0,0.12,0.96,0.34,0.38);
      for (const x of [-0.46,0.46]) box(p.head,m.steel,x,0,0.14,0.13,0.39,0.45);
      break;
    case "mantis":
      for (const jaw of [p.jawL, p.jawR]) jaw.scale.set(1.08, 1.10, 1.08);
      p.beak.scale.x = 0.55;
      break;
    case "orca":
      p.beak.scale.x=1.75;
      for (const x of [-0.22,0.22]) box(p.beak,m.gunmetal,x,0.19,0.4,0.1,0.19,0.87).rotation.x=0.14;
      break;
    case "helix":
      for (let i=0;i<12;i++) {
        const a=i*TAU/12;
        box(p.drum,paint,(i-5.5)*0.065,0.3*Math.cos(a),0.3*Math.sin(a),0.08,0.09,0.19).rotation.x=a;
      }
      break;
    case "mill":
      for (const x of [-0.35,0.35]) add(p.drum,new T.CylinderGeometry(0.355,0.355,0.19,16),m.ar500,x,0,0).rotation.z=Math.PI/2;
      break;
    case "ember":
      hoop(p.sawBlade,m.copper,0.35,0);
      p.sawBlade.children.at(-1).rotation.set(0,Math.PI/2,0);
      break;
    case "twin": {
      const blade=p.sawBlade;
      const copy=blade.clone();
      copy.position.set(0.34,0,0);
      blade.position.x=-0.17;
      blade.add(copy);

      break;
    }
    case "needle":
      for (const x of [-0.52, 0.52]) box(p.ram, m.titanium, x, -0.09, 0.34, 0.14, 0.14, 0.72);
      break;
    case "bastion":
      box(p.ram, paint, 0, 0.23, 0.02, 1.96, 0.42, 0.16).rotation.x = 0.34;
      box(p.ram, m.hazard, 0, 0.38, 0.16, 1.95, 0.09, 0.08);
      break;
    case "halo":
      hoop(p.tilt, m.copper, 0.62, 1.00);
      p.tilt.children.at(-1).position.z = 0.08;
      // 扩散环与两侧支撑立柱固定在车体支架上，避免旋转转子扫过。
      for (const x of [-0.62, 0.62]) box(p.tilt, m.steel, x, 0.76, 0.08, 0.10, 0.40, 0.08);
      break;
    case "storm":
      box(p.plasmaCore,m.steel,0,0.31,0,0.16,0.74,0.16);
      for (let i=0;i<5;i++) hoop(p.plasmaCore,i===4?m.cyanGlow:m.copper,0.14,0.26+i*0.11);
      break;
  }
}
