/* РУБЕЖ · автономная Three.js-игра. Лицензии моделей и карт материалов доступны в меню паузы. */
window.startRubezhGame = function startRubezhGame(resources) {
'use strict';
const $ = id => document.getElementById(id);
const TAU = Math.PI * 2, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const V = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z);
const rnd = (a,b) => a + Math.random() * (b-a);
const money = n => Math.round(n).toLocaleString('ru-RU') + ' ₽';
const pad = n => String(n).padStart(2,'0');
const PLANE_DISTANCE = 15000;
const PLANE_CRUISE_SPEED = 87;
const PLANE_APPROACH_SPEED = 28;
const DRONE_DIFFICULTIES = {
  easy: {title:'Учебная', objectiveArmor:.8, defenseArmor:.9, range:.88, spread:1.38, damage:.76, lock:1.32, reserves:4, missiles:1, note:'Меньше позиций ПВО и четыре аппарата в резерве.'},
  normal: {title:'Обычная', objectiveArmor:1, defenseArmor:1, range:1, spread:1, damage:1, lock:1, reserves:3, missiles:2, note:'Штатная оборона базы и три аппарата в резерве.'},
  hard: {title:'Сложная', objectiveArmor:1.6, defenseArmor:1.3, range:1.13, spread:.58, damage:1.22, lock:.7, reserves:3, missiles:3, note:'Больше позиций ПВО, точнее огонь, прочность целей ×1,6.'}
};
const touch = matchMedia('(pointer:coarse)').matches
  || (navigator.maxTouchPoints > 0 && !matchMedia('(pointer:fine) and (hover:hover)').matches);
document.documentElement.classList.toggle('touch-ui',touch);
const canvas = $('world');
const startup = window.rubezhStartup;
let renderer;
try {
  renderer = window.__QA_RENDERER__ || new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:touch?'default':'high-performance'});
} catch (e) {
  startup.fail('Не удалось включить 3D. Открой игру в браузере с поддержкой WebGL 2.');
  console.error(e); return;
}
renderer.setPixelRatio(Math.min(devicePixelRatio || 1,touch ? 1.5 : 2.0));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.35;
renderer.outputColorSpace=THREE.SRGBColorSpace;
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x969787,.0022);
const camera = new THREE.PerspectiveCamera(64,innerWidth/innerHeight,.24,1600);
camera.rotation.order='YXZ'; scene.add(camera);
const hemisphere=new THREE.HemisphereLight(0xc9d4cc,0x39432a,2.1); scene.add(hemisphere);
const sun=new THREE.DirectionalLight(0xffce93,3.5); sun.position.set(-100,85,-130); sun.castShadow=true;scene.add(sun.target);
sun.shadow.mapSize.set(touch?1024:2048,touch?1024:2048); sun.shadow.camera.left=-145; sun.shadow.camera.right=145;
sun.shadow.camera.top=145; sun.shadow.camera.bottom=-145; sun.shadow.camera.far=520; sun.shadow.normalBias=.06; sun.shadow.bias=-.0003; scene.add(sun);
const sunOffset = V(-100,85,-130), shadowRight = V(), shadowUp = V(), shadowCenter = V();
const shadowPixel = (sun.shadow.camera.right-sun.shadow.camera.left)/sun.shadow.mapSize.x;
const fill=new THREE.DirectionalLight(0x9fc7cc,.4);fill.position.set(60,55,70);scene.add(fill);
const ambientTime = {t:0};
const env = {time:'dusk',weather:'clear',season:'autumn',wind:3};
const MAT={};
function mat(name,color,metalness=.25,roughness=.6){ return MAT[name]=new THREE.MeshStandardMaterial({color,metalness,roughness}); }
mat('olive',0x535e42,.48,.47);mat('dark',0x26352d,.6,.42);mat('steel',0x879185,.7,.4);
mat('black',0x17201c,.4,.55);mat('rubber',0x202623,.05,.95);mat('concrete',0x92988a,.05,.92);
mat('wall',0xb0b5a1,.08,.83);mat('rust',0x795442,.35,.8);mat('sand',0x8e9475,.15,.85);
mat('glass',0x30525a,.7,.18);mat('white',0xc8c9b4,.35,.47);mat('wing',0x7e856b,.35,.5);
mat('red',0x9b543d,.25,.65);mat('wood',0x4e5941,.03,.9);
const lampMat=new THREE.MeshBasicMaterial({color:0xffd99b});
const redLampMat=new THREE.MeshBasicMaterial({color:0xff6549});
const greenLampMat=new THREE.MeshBasicMaterial({color:0xb4f2a4});
function mesh(geometry,material,parent,x=0,y=0,z=0){const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);m.castShadow=true;m.receiveShadow=true;if(parent)parent.add(m);return m;}
const artPack = resources;
const pendingTextures = [];
const parallelTextures = touch ? 2 : 4;
let loadingTextures = false;
let activeTextures = 0;
const artTextureCache = new Map();
const artGeometryCache = new Map();
const glassMaterials = [];
const foliageMaterials = [];
const canopyShadows = new WeakMap();
const textureAnisotropy = Math.min(touch ? 4 : 8, renderer.capabilities?.getMaxAnisotropy?.() || 8);
const texturePlaceholder = document.createElement('canvas');
texturePlaceholder.width = texturePlaceholder.height = 1;
const placeholderContext = texturePlaceholder.getContext('2d');
placeholderContext.fillStyle = '#b2b7a9';
placeholderContext.fillRect(0,0,1,1);

function canopyPreview(preview) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = preview.size;
  const context = canvas.getContext('2d');
  const rgba = context.createImageData(preview.size,preview.size);
  const bytes = atob(preview.pixels);
  for (let i=0;i<bytes.length;i++) {
    const sample = bytes.charCodeAt(i);
    const pigment = .48+(sample&15)/15;
    for (let c=0;c<3;c++) rgba.data[4*i+c] = preview.rgb[c]*pigment;
    rgba.data[4*i+3] = (sample>>4)*17;
  }
  context.putImageData(rgba,0,0);
  return canvas;
}

function flatTexturePixel(color) {
  const image=document.createElement('canvas');
  image.width=image.height=1;
  const ctx=image.getContext('2d');
  ctx.fillStyle=color;ctx.fillRect(0,0,1,1);
  return image;
}
function paintPreviewCanvas(preview) {
  const canvas=document.createElement('canvas');
  canvas.width=preview.width;
  canvas.height=preview.height;
  const context=canvas.getContext('2d');
  const image=context.createImageData(canvas.width,canvas.height);
  const rgb=atob(preview.rgb);
  for(let i=0,j=0;i<rgb.length;i+=3,j+=4) {
    image.data[j]=rgb.charCodeAt(i);
    image.data[j+1]=rgb.charCodeAt(i+1);
    image.data[j+2]=rgb.charCodeAt(i+2);
    image.data[j+3]=255;
  }
  context.putImageData(image,0,0);
  return canvas;
}
const flatNormal=flatTexturePixel('#8080ff');
const neutralORM=flatTexturePixel('#ffff00');
const nightWindows=[];
function artTexture(name, highPriority = false, preview = null, usage = 'scene') {
  const key=usage+'|'+name;
  if (artTextureCache.has(key)) return artTextureCache.get(key);
  const source = artPack.textures[name];
  if (!source) throw new Error(`Нет карты материала ${name}`);
  const paint=usage==='surface'?artPack.paintPreviews?.[name]:null;
  const fallback=usage==='normal'?flatNormal:usage==='orm'?neutralORM:texturePlaceholder;
  const image=preview?canopyPreview(preview):paint?paintPreviewCanvas(paint):fallback;
  const texture = new THREE.CanvasTexture(image);
  texture.name = name;
  texture.colorSpace = usage==='normal'||usage==='orm'?THREE.NoColorSpace:THREE.SRGBColorSpace;
  texture.flipY=usage==='scene';
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.anisotropy = textureAnisotropy;
  artTextureCache.set(key,texture);
  if (typeof Image === 'function') {
    const request = {texture,source};
    if (highPriority || paint) pendingTextures.unshift(request);
    else pendingTextures.push(request);
    if (loadingTextures) loadPendingTextures();
  }
  return texture;
}

function loadPendingTextures() {
  loadingTextures = true;
  while (activeTextures<parallelTextures && pendingTextures.length) {
    const request=pendingTextures.shift();
    const {texture,source}=request;
    const image = new Image();
    image.decoding = 'async';
    activeTextures++;
    let finished = false;
    const timer = window.setTimeout(() => finish(false),7500);

    function finish(loaded) {
      if (finished) return;
      finished = true;
      window.clearTimeout(timer);
      image.onload = image.onerror = null;
      if (loaded) {
        texture.image = image;
        texture.needsUpdate = true;
        surfaceRevision++;
      } else {
        image.removeAttribute('src');
        if(!request.retried)texture.userData.retrySource=source;
      }
      activeTextures--;
      loadPendingTextures();
    }

    image.onload = () => finish(true);
    image.onerror = () => finish(false);
    try { image.src = source; }
    catch (error) { finish(false); }
  }
}

function prioritiseMaterials(roots) {
  const priority=new Map();
  for(const root of roots.filter(Boolean)){
    root.traverse(part=>{
      const list=Array.isArray(part.material)?part.material:[part.material];
      for(const material of list){
        if(!material)continue;
        for(const map of [material.map,material.normalMap,material.roughnessMap,material.emissiveMap,material.aoMap]){
          if(!map || priority.has(map))continue;
          priority.set(map,priority.size);
          if(map.userData.retrySource){
            pendingTextures.push({texture:map,source:map.userData.retrySource,retried:true});
            delete map.userData.retrySource;
          }
        }
      }
    });
  }
  pendingTextures.sort((a,b)=>(priority.get(a.texture)??1e6)-(priority.get(b.texture)??1e6));
  if(loadingTextures)loadPendingTextures();
}

function unpackArtPart(part) {
  const data = new DataView(artPack.geometry,part.offset,part.length);
  const count = part.vertices, stride = 20;
  const positions = new Float32Array(count*3);
  const normals = new Float32Array(count*3);
  const uvs = new Float32Array(count*2);
  for (let i=0; i<count; i++) {
    const offset = i*stride;
    for (let axis=0; axis<3; axis++) {
      positions[i*3+axis] = data.getInt16(offset+axis*2,true)/16384;
      normals[i*3+axis] = data.getInt16(offset+6+axis*2,true)/127;
    }
    uvs[i*2] = data.getFloat32(offset+12,true);
    uvs[i*2+1] = data.getFloat32(offset+16,true);
  }
  const indexOffset = part.offset+count*stride;
  const indexCount = (part.length-count*stride)/part.indexWidth;
  const indices = part.indexWidth === 2 ? new Uint16Array(artPack.geometry,indexOffset,indexCount)
    : new Uint32Array(artPack.geometry,indexOffset,indexCount);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));
  geometry.setAttribute('normal',new THREE.BufferAttribute(normals,3));
  geometry.setAttribute('uv',new THREE.BufferAttribute(uvs,2));
  geometry.setIndex(new THREE.BufferAttribute(indices,1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function artMaterial(style) {
  const map = style.map ? artTexture(style.map) : null;
  const material = new THREE.MeshStandardMaterial({
    name: style.name, map, color: style.color,
    roughness: style.roughness, metalness: style.metalness,
    side: style.masked ? THREE.DoubleSide : THREE.FrontSide,
    alphaTest: style.masked ? .41 : 0, alphaToCoverage: style.masked
  });
  if (style.glass) {
    material.emissive.setHex(0x9c9579);
    material.emissiveMap = map;
    material.emissiveIntensity = .07;
    glassMaterials.push(material);
  }
  if (style.masked) foliageMaterials.push(material);
  return material;
}


// The new equipment is authored as ordinary glTF 2.0 GLB files. It has two
// shared texture maps and independent, translation-only hinge/rotor nodes.
const fieldMaterials = new Map();
let surfaceRevision=0;
const sharedFieldGeometry = new WeakSet();

function disposeModelPart(part) {
  if (part.geometry && !sharedFieldGeometry.has(part.geometry)) part.geometry.dispose();
}

function canopyWind(shader) {
  shader.uniforms.uCanopyTime = groundUniforms.uTime;
  shader.vertexShader = 'uniform float uCanopyTime;\n'+shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    float windPhase = position.y*.41;
    #ifdef USE_INSTANCING
      windPhase += dot(instanceMatrix[3].xz,vec2(.057,.083));
    #endif
    float upper = smoothstep(1.5,10.5,position.y);
    transformed.x += upper*(.057*sin(uCanopyTime*1.5+windPhase)+.021*sin(uCanopyTime*2.7+position.z));
    transformed.z += upper*.045*cos(uCanopyTime*1.13+windPhase+position.x*.43);
  `);
}

function fieldMaterial(gltf, index) {
  const source = gltf.materials[index];
  const pbr = source.pbrMetallicRoughness;
  function textureName(info) {
    if (!info) return null;
    const texture = gltf.textures[info.index];
    const image = gltf.images[texture.extensions?.EXT_texture_webp?.source ?? texture.source];
    const path = /^\.\.\/textures\/([a-zA-Z0-9_-]+)\.webp$/.exec(image.uri);
    if (!path) throw new Error('Неизвестная карта материала GLB.');
    return path[1];
  }
  const colorMap = textureName(pbr.baseColorTexture);
  const roughMap = textureName(pbr.metallicRoughnessTexture);
  const occlusionMap = textureName(source.occlusionTexture);
  const normalMap=textureName(source.normalTexture);
  const emissionMap=textureName(source.emissiveTexture);
  const key = JSON.stringify([source,colorMap,roughMap,occlusionMap,normalMap,emissionMap]);
  if (fieldMaterials.has(key)) return fieldMaterials.get(key);
  function map(name, usage='surface') {
    if(!name)return null;
    const preview=usage==='surface' && name===colorMap && source.extras?.canopyPreview;
    return artTexture(name,Boolean(preview),preview,usage);
  }
  const tint = pbr.baseColorFactor || [1,1,1,1];
  const glass = source.alphaMode === 'BLEND';
  const masked = source.alphaMode === 'MASK';
  const material = new THREE.MeshStandardMaterial({
    name: source.name, map:map(colorMap), color:new THREE.Color().setRGB(...tint.slice(0,3)),
    roughnessMap:map(roughMap,'orm'), metalnessMap:map(roughMap,'orm'), aoMap:map(occlusionMap,'orm'),
    aoMapIntensity:source.occlusionTexture?.strength??1,
    normalMap:map(normalMap,'normal'),normalScale:new THREE.Vector2().setScalar(source.normalTexture?.scale??1),
    emissive:new THREE.Color().setRGB(...(source.emissiveFactor||[0,0,0])),emissiveMap:map(emissionMap),
    metalness:pbr.metallicFactor ?? 1, roughness:pbr.roughnessFactor ?? 1,
    transparent:glass, opacity:tint[3], depthWrite:!glass,
    alphaTest:masked ? source.alphaCutoff ?? .5 : 0, alphaToCoverage:masked,
    side:source.doubleSided ? THREE.DoubleSide : THREE.FrontSide
  });
  if(source.extras?.nightWindows || emissionMap==='works-glow'){
    material.userData.nightWindows=true;
    material.emissiveIntensity=env.time==='night'?1:env.time==='dusk'?.40:.055;
    nightWindows.push(material);
  }
  if (source.extras?.foliage) {
    material.userData.species = source.extras.foliage;
    foliageMaterials.push(material);
    // A spray has outward-facing canopy normals on both sides of the leaves.
    // A camera orbit should not make the shaded half of the tree swap sides.
    material.onBeforeCompile = shader=>{
      canopyWind(shader);
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\nnormal *= faceDirection;');
    };
    const depth = new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,
      map:material.map,alphaTest:material.alphaTest,side:THREE.DoubleSide});
    depth.onBeforeCompile = canopyWind;
    canopyShadows.set(material,depth);
  }
  fieldMaterials.set(key,material);
  return material;
}

function decodeFieldModel(bytes) {
  const view = new DataView(bytes);
  if (view.getUint32(0,true)!==0x46546c67 || view.getUint32(4,true)!==2 ||
      view.getUint32(8,true)!==bytes.byteLength || view.getUint32(16,true)!==0x4e4f534a) {
    throw new Error('Повреждён файл модели GLB.');
  }
  const jsonLength = view.getUint32(12,true);
  const jsonBytes = new Uint8Array(bytes,20,jsonLength);
  const json = typeof TextDecoder==='function' ? new TextDecoder().decode(jsonBytes)
    : Array.from(jsonBytes,byte=>String.fromCharCode(byte)).join('');
  const gltf = JSON.parse(json);
  const binaryStart = 28+jsonLength;
  if(view.getUint32(24+jsonLength,true)!==0x004e4942) throw new Error('В модели отсутствует геометрия.');
  const attributes = new Map();
  function attribute(index) {
    if(attributes.has(index)) return attributes.get(index);
    const spec = gltf.accessors[index], segment = gltf.bufferViews[spec.bufferView];
    const width = {VEC4:4,VEC3:3,VEC2:2,SCALAR:1}[spec.type];
    const ArrayType = {5121:Uint8Array,5126:Float32Array,5123:Uint16Array,5125:Uint32Array}[spec.componentType];
    if(!width || !ArrayType || segment.byteStride || segment.buffer!==0) throw new Error('Неизвестный формат геометрии.');
    const offset = (segment.byteOffset||0)+(spec.byteOffset||0);
    if((spec.byteOffset||0)+spec.count*width*ArrayType.BYTES_PER_ELEMENT>segment.byteLength) throw new Error('Повреждены данные модели.');
    const values = new ArrayType(bytes,binaryStart+offset,spec.count*width);
    const result = new THREE.BufferAttribute(values,width,spec.normalized === true);
    attributes.set(index,result);
    return result;
  }
  function parts(meshId) {
    return gltf.meshes[meshId].primitives.map(part=>{
      const geometry = new THREE.BufferGeometry();
      sharedFieldGeometry.add(geometry);
      geometry.setAttribute('position',attribute(part.attributes.POSITION));
      geometry.setAttribute('normal',attribute(part.attributes.NORMAL));
      geometry.setAttribute('uv',attribute(part.attributes.TEXCOORD_0));
      if(part.attributes.TANGENT!==undefined)geometry.setAttribute('tangent',attribute(part.attributes.TANGENT));
      const material = fieldMaterial(gltf,part.material);
      if (part.attributes.COLOR_0!==undefined) {
        geometry.setAttribute('color',attribute(part.attributes.COLOR_0));
        material.vertexColors = true;
      }
      geometry.setIndex(attribute(part.indices));
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      return {geometry,material};
    });
  }
  const parents = new Map(), lodNodes = new Set();
  for (const node of gltf.nodes) {
    for (const child of node.children||[]) parents.set(child,node.name);
    for (const alternate of node.extensions?.MSFT_lod?.ids||[]) lodNodes.add(alternate);
  }
  const nodes = gltf.nodes.flatMap((node,index)=>{
    if (lodNodes.has(index)) return [];
    const lod = node.extensions?.MSFT_lod?.ids?.[0];
    return [{slot:node.name, parent:parents.get(index)||null, axis:node.extras?.spinAxis||null,
      position:node.translation||[0,0,0], parts:parts(node.mesh),
      distantParts:lod===undefined ? null : parts(gltf.nodes[lod].mesh)}];
  });
  const [min,max] = gltf.extras.bounds;
  return {nodes,unit:1,size:max.map((value,i)=>value-min[i])};
}

function artAsset(name) {
  if (artPack.modelFiles?.[name] && !artGeometryCache.has(name)) {
    artGeometryCache.set(name,decodeFieldModel(artPack.modelFiles[name]));
  }
  if (!artGeometryCache.has(name)) {
    const source = artPack.models[name];
    if (!source) throw new Error(`Нет модели ${name}`);
    const materials = new Map();
    const nodes = source.nodes.map(node=>({...node,parts:node.parts.map(part=>{
      const label = part.material.name;
      if (!materials.has(label)) materials.set(label,artMaterial(part.material));
      return {geometry:unpackArtPart(part),material:materials.get(label)};
    })}));
    artGeometryCache.set(name,{...source,nodes});
  }
  return artGeometryCache.get(name);
}

function artScale(asset, dimensions) {
  const [x,y,z] = asset.size;
  const uniform = dimensions.width ? dimensions.width/x : dimensions.height ? dimensions.height/y : dimensions.depth ? dimensions.depth/z : asset.unit;
  return V(dimensions.width ? dimensions.width/x : uniform,
    dimensions.height ? dimensions.height/y : uniform,dimensions.depth ? dimensions.depth/z : uniform);
}

function makeDistanceGroup(near,far,distance) {
  const lod=new THREE.LOD();
  lod.addLevel(near,0);lod.addLevel(far,distance,.12);
  far.visible=false;
  return lod;
}
function artModel(name, dimensions = {}) {
  const asset = artAsset(name);
  const root = new THREE.Group();
  root.name = `Модель ${name}`;
  const visual = new THREE.Group();
  visual.scale.copy(artScale(asset,dimensions));
  root.add(visual);
  const slots = {};
  const props = [];
  for (const node of asset.nodes) {
    const pivot = new THREE.Group();
    pivot.position.fromArray(node.position);
    pivot.userData.spinAxis = node.axis;
    slots[node.slot] = pivot;
    if (node.axis) props.push(pivot);
    const close=node.distantParts?new THREE.Group():pivot;
    for (const part of node.parts) {
      const geometry = sharedFieldGeometry.has(part.geometry) ? part.geometry : part.geometry.clone();
      mesh(geometry,part.material,close);
    }
    if(node.distantParts) {
      const far=new THREE.Group();
      for(const part of node.distantParts)mesh(part.geometry,part.material,far);
      const longest=Math.max(...asset.size.map((v,i)=>v*visual.scale.getComponent(i)));
      pivot.add(makeDistanceGroup(close,far,Math.max(28,longest*(touch?5.5:8))));
    }
  }
  for (const node of asset.nodes) (slots[node.parent] || visual).add(slots[node.slot]);
  root.userData.slots = slots;
  root.userData.props = props;
  return root;
}

function spinProps(model, amount) {
  for (const prop of model.userData.props) prop.rotation[prop.userData.spinAxis || 'z'] += amount;
}

function addArtInstances(parent, name, placements, castShadow = false, parts = null, finish = null) {
  if (!placements.length) return;
  const asset = artAsset(name);
  const node=asset.nodes[0];
  if(!parts && node.distantParts) {
    // One instanced draw per material and active level in each spatial cell.
    const cells=new Map(),span=name==='walkup'?165:80;
    for(const item of placements) {
      const key=Math.floor(item.x/span)+','+Math.floor(item.z/span);
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key).push(item);
    }
    for(const entries of cells.values()) {
      const center=V();
      for(const item of entries)center.add(V(item.x,item.y||0,item.z));
      center.divideScalar(entries.length);
      const local=entries.map(item=>({...item,x:item.x-center.x,y:(item.y||0)-center.y,z:item.z-center.z}));
      const radius=Math.max(...local.map(p=>Math.hypot(p.x,p.z)));
      const size=Math.max(...entries.map(p=>Math.max(...asset.size.map((value,i)=>value*artScale(asset,p).getComponent(i)))));
      const close=new THREE.Group(),far=new THREE.Group();
      addArtInstances(close,name,local,castShadow,node.parts,finish);
      addArtInstances(far,name,local,false,node.distantParts,finish);
      const lod=makeDistanceGroup(close,far,Math.max(25,size*(touch?3.3:4.8))+radius);
      lod.position.copy(center);
      parent.add(lod);
    }
    return;
  }
  const transform = new THREE.Object3D();
  const matrices = placements.map(place=>{
    transform.position.set(place.x,place.y ?? 0,place.z);
    transform.rotation.y = place.yaw || 0;
    transform.scale.copy(artScale(asset,place));
    transform.updateMatrix();
    return transform.matrix.clone();
  });
  for (const original of parts || asset.nodes[0].parts) {
    const part=finish ? finish(original) : original;
    const batch = new THREE.InstancedMesh(part.geometry,part.material,placements.length);
    batch.name = `Модели ${name}`;
    batch.castShadow = castShadow;
    batch.receiveShadow = !part.material.alphaTest;
    if (canopyShadows.has(part.material)) batch.customDepthMaterial = canopyShadows.get(part.material);
    matrices.forEach((matrix,index)=>{
      batch.setMatrixAt(index,matrix);
      if (placements[index].tint) batch.setColorAt(index,placements[index].tint);
    });
    batch.instanceMatrix.needsUpdate = true;
    batch.computeBoundingSphere();
    parent.add(batch);
  }
}

function addTreeGrove(parent, species, positions) {
  if (!positions.length) return;
  const asset = artAsset(species);
  const cells = new Map();
  for (const tree of positions) {
    const key = Math.floor(tree.x/155)+','+Math.floor(tree.z/155);
    if (!cells.has(key)) cells.set(key,[]);
    cells.get(key).push(tree);
  }
  for (const trees of cells.values()) {
    const grove = new THREE.LOD();
    // Each instanced grove switches as a unit; its centre must be in the
    // grove itself, including those many kilometres from the world origin.
    for (const tree of trees) {
      grove.position.x += tree.x/trees.length;
      grove.position.z += tree.z/trees.length;
    }
    const placements = trees.map(tree=>{
      const variation = Math.sin(tree.x*1.37+tree.z*.71);
      const width = tree.height*asset.size[0]/asset.size[1]*(1+variation*.145);
      return {...tree,x:tree.x-grove.position.x,z:tree.z-grove.position.z,
        y:terrainHeight(tree.x,tree.z)-.085,width,
        depth:tree.height*asset.size[2]/asset.size[1]*(1-variation*.076),
        tint:new THREE.Color().setRGB(.93+.075*variation,.93+.044*variation,.89-.05*variation)};
    });
    const node = asset.nodes[0];
    const close = new THREE.Group();
    addArtInstances(close,species,placements,!touch && parent.name==='Основной сектор',node.parts);
    grove.addLevel(close,0);
    if (node.distantParts) {
      const far = new THREE.Group();
      addArtInstances(far,species,placements,false,node.distantParts);
      const radius = Math.max(...placements.map(p=>Math.hypot(p.x,p.z)));
      grove.addLevel(far,(touch?54:86)+radius*.58,.16);
      far.visible = false;
    }
    parent.add(grove);
  }
}

function updateArtLighting(night, season) {
  for (const glass of glassMaterials) glass.emissiveIntensity = night ? .38 : .07;
  for (const material of nightWindows)material.emissiveIntensity=night?1:env.time==='dusk'?.40:.055;
  for (const leaves of foliageMaterials) {
    const evergreen = leaves.userData.species==='pine';
    leaves.visible = evergreen || season!=='winter';
    if (season==='winter') leaves.color.setRGB(.95,1.02,1.09);
    else if (season==='autumn' && !evergreen) leaves.color.setRGB(2.15,.93,.44);
    else leaves.color.setRGB(1,1,1);
  }
}

for (const [material, texture] of Object.entries({olive:'paint',dark:'paint',steel:'metal',black:'metal',
  concrete:'concrete',wall:'brick',rust:'metal',sand:'canvas',white:'paint',wing:'paint',wood:'canvas'})) {
  MAT[material].map = artTexture(texture);
}
artAsset('chopper');

const helipadMat = (()=>{
  const image = document.createElement('canvas');
  image.width = image.height = 256;
  const ctx = image.getContext('2d');
  ctx.fillStyle = '#4f5650';
  ctx.fillRect(0,0,256,256);
  ctx.beginPath();
  ctx.arc(128,128,98,0,TAU);
  ctx.strokeStyle = '#c4c3ad';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = '#d3d2b6';
  for (const x of [90,154]) ctx.fillRect(x,82,12,92);
  ctx.fillRect(97,122,58,12);
  const map = new THREE.CanvasTexture(image);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = textureAnisotropy;
  return new THREE.MeshStandardMaterial({map,roughness:.91});
})();

const LAND = { width: 2400, near: -1350, join: 450, far: 15650, columns: 120 };
const CITY_CENTERS = [12865, 8165, 3165];
const landLength = LAND.far - LAND.near;
const groundLayout = document.createElement('canvas');
groundLayout.width = 1024;
groundLayout.height = 4096;
const layoutContext = groundLayout.getContext('2d');
layoutContext.fillStyle = '#000';
layoutContext.fillRect(0, 0, groundLayout.width, groundLayout.height);
layoutContext.setTransform(groundLayout.width / LAND.width, 0, 0, groundLayout.height / landLength,
  groundLayout.width / 2, -LAND.near * groundLayout.height / landLength);

const terrainLayoutTexture = new THREE.CanvasTexture(groundLayout);
terrainLayoutTexture.minFilter = THREE.LinearMipmapLinearFilter;
terrainLayoutTexture.anisotropy = textureAnisotropy;
// Green stores the land use. Red and blue remain independent road and water coverage.
const surfaceColors = {
  grass:'#000000', field:'#007100', soil:'#009e00',
  paving:'#00ff00', road:'#ffcf00', water:'#0089ff', dirt:'#00c500'
};
const fieldParcels = [];
function fieldRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state,1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function districtLanes(color, width, points) {
  layoutContext.strokeStyle = color;
  layoutContext.lineWidth = width;
  layoutContext.lineJoin = 'round';
  layoutContext.lineCap = 'round';
  layoutContext.beginPath();
  layoutContext.moveTo(...points[0]);
  for (let i=1;i<points.length;i++) layoutContext.lineTo(...points[i]);
  layoutContext.stroke();
}

function fieldParcel(side, left, right, near, far, variety, yaw, random, settled) {
  const width = right-left, length = far-near;
  const x = side*(left+right)*.5, z = (near+far)*.5;
  layoutContext.save();
  layoutContext.translate(x,z);
  layoutContext.rotate(yaw);
  const halfX=width*.5-3, halfZ=length*.5-4;
  const corners = [
    [-halfX+random()*6,-halfZ+random()*9],[halfX-3,-halfZ+random()*7],
    [halfX+random()*4,halfZ-7],[-halfX+random()*8,halfZ+random()*4]
  ];
  layoutContext.fillStyle = ['#003b00','#006900','#009c00'][variety];
  layoutContext.beginPath();
  layoutContext.moveTo(...corners[0]);
  for(let i=1;i<4;i++) layoutContext.lineTo(...corners[i]);
  layoutContext.closePath();
  layoutContext.fill();
  layoutContext.restore();
  fieldParcels.push({x,z,width,length,yaw,variety,settled});
}

function paintFieldDistricts() {
  const random=fieldRandom(87341);
  for (const side of [-1,1]) {
    let row=0;
    for (let z=LAND.near-20;z<LAND.far;) {
      const size=175+random()*168, middle=z+size*.5;
      const city=CITY_CENTERS.some(center=>Math.abs(center-middle)<1110);
      const inner=city?535+random()*40:middle<430?125+random()*45:38+random()*84;
      const boundary=inner+95+random()*138, outer=boundary+124+random()*184;
      const edges=[inner,boundary,outer,outer+130+random()*176];
      for (let i=0;i<3;i++) {
        const kind=(row+i+Math.floor(random()*3))%3;
        fieldParcel(side,edges[i],edges[i+1],z,z+size,kind,
          side*(random()-.5)*.075,random,city);
      }
      if (row%3===1 && !city) {
        districtLanes(surfaceColors.dirt,5.7,[[side*(inner-14),z+18],
          [side*(boundary-32),z+2],[side*(outer-43),z+6],[side*(outer+53),z-9]]);
      }
      z+=size+6+random()*9;
      row++;
    }
  }
  fieldParcel(-1,30,100,78,124,1,.06,random,false);
  fieldParcel(1,33,109,83,142,0,-.09,random,false);
  districtLanes(surfaceColors.dirt,5.4,[[-5,86],[-30,76],[-91,70],[-144,87],[-193,106]]);
  districtLanes(surfaceColors.dirt,6,[[-56,-144],[-92,-157],[-158,-172],[-225,-193],[-283,-183]]);
}
paintFieldDistricts();

function cityCourtyards(width, length) {
  for(let row=0;row<11;row++) for(const side of [-1,1]) for(let i=0;i<3;i++) {
    const x=side*[115,252,402][i], z=-length*.415+row*166;
    const yardWidth=75+(i+row)%3*11;
    const facing=side*((i+row)%2?1:-1);
    layoutContext.fillStyle='#00e500';
    layoutContext.fillRect(x-yardWidth*.5,z-43,yardWidth,87);
    layoutContext.fillStyle='#001000';
    layoutContext.fillRect(x-yardWidth*.5+4,z-39,yardWidth-8,74);
    layoutContext.fillStyle='#00f600';
    layoutContext.fillRect(x-20,z-20,40,40);
    layoutContext.fillRect(x+facing*19-(facing<0?24:0),z+13,24,4);
    if ((row+i)%3!==0) {
      layoutContext.fillStyle='#00ec00';
      layoutContext.fillRect(x-23,z+32,39,13);
    }
  }
}

function paintRiver(width, length) {
  const edge=[];
  for (let x=-width/2;x<=width/2;x+=32) {
    const bend=THREE.MathUtils.smoothstep(Math.abs(x),20,210);
    edge.push([x,bend*(9*Math.sin(x*.014)+10*Math.sin(x*.006-.5))]);
  }
  if(edge[edge.length-1][0]<width/2) edge.push([width/2,edge[edge.length-1][1]]);
  districtLanes('#001e00',length+35,edge);
  districtLanes('#00bb00',length+13,edge);
  districtLanes(surfaceColors.water,length,edge);
}

function paintTerrain(kind, x, z, width, length, angle = 0) {
  layoutContext.save();
  layoutContext.translate(x,z);
  layoutContext.rotate(angle);
  if(kind==='water') paintRiver(width,length);
  else {
    if(kind==='road') {
      const urban=CITY_CENTERS.some(center=>Math.abs(z-center)<=1000);
      const margin=urban?5:3.1;
      layoutContext.fillStyle=urban?'#00e900':surfaceColors.dirt;
      layoutContext.fillRect(-width/2-margin,-length/2-margin,width+2*margin,length+2*margin);
    }
    layoutContext.fillStyle=surfaceColors[kind];
    layoutContext.fillRect(-width/2,-length/2,width,length);
    if(kind==='paving' && width>650 && length>1200) cityCourtyards(width,length);
  }
  layoutContext.restore();
}

function terrainHeight(x, z) {
  let cityEdge = Infinity;
  for (const center of CITY_CENTERS) cityEdge = Math.min(cityEdge,Math.abs(z-center));
  const urban = 1 - THREE.MathUtils.smoothstep(cityEdge, 1000, 1340);
  const edge = THREE.MathUtils.smoothstep(Math.abs(x), 276 + urban * 245, 1120);
  const rise = 32 + Math.sin(x * .006 + z * .0025) * 19
    + Math.cos(z * .012 - x * .005) * 13 + Math.sin(z * .028) * 4;
  const outer=THREE.MathUtils.smoothstep(Math.abs(x),520+urban*120,1140);
  const ridge=26+34*Math.sin(x*.0036+z*.0017)**2+13*Math.cos(z*.0042+x*.002);
  return -.12 + edge*Math.max(2,rise)*(1+.55*Math.sin(z*.0007)**2) + outer*ridge;
}

const landCoverMap = artTexture('land-cover');
landCoverMap.colorSpace = THREE.NoColorSpace;

const groundUniforms = {
  uLandCover: { value: landCoverMap },
  uLandMask: { value: terrainLayoutTexture },
  uGrass: { value: artTexture('grass') },
  uSoil: { value: artTexture('soil') },
  uRoad: { value: artTexture('asphalt') },
  uPaving: { value: artTexture('concrete') },
  uSeasonColor: { value: new THREE.Color(0xd5c5a5) },
  uWaterColor: { value: new THREE.Color(0x4a7478) },
  uSnow: { value: 0 },
  uRain: { value: 0 },
  uTime: { value: 0 }
};

const groundMat = new THREE.MeshStandardMaterial({ roughness: .92 });
groundMat.onBeforeCompile = shader => {
  Object.assign(shader.uniforms, groundUniforms);
  shader.vertexShader = `varying vec2 vGroundXZ;\n${shader.vertexShader}`
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGroundXZ = position.xz;');
  shader.fragmentShader = `
    varying vec2 vGroundXZ;
    uniform sampler2D uLandMask, uGrass, uSoil, uRoad, uPaving, uLandCover;
    uniform vec3 uSeasonColor,uWaterColor;
    uniform float uRain,uSnow,uTime;
    ${shader.fragmentShader}`
    .replace('#include <map_fragment>', `
      vec2 p = vGroundXZ;
      vec2 layoutUV = vec2(p.x / ${LAND.width.toFixed(1)} + .5, 1. - (p.y - (${LAND.near.toFixed(1)})) / ${landLength.toFixed(1)});
      vec3 zone = texture2D(uLandMask, layoutUV).rgb;
      vec2 dxz = fwidth(p);
      float footprint = max(dxz.x,dxz.y);
      float nearDetail = 1.0-smoothstep(.11,1.65,footprint);
      vec3 region = texture2D(uLandCover, p/vec2(862.0,1117.0) + vec2(.43,.26)).rgb;
      vec2 diagonal = mat2(.83,.56,-.56,.83)*p;
      vec3 blades = texture2D(uGrass,p/8.6).rgb;
      vec3 turf = texture2D(uGrass,diagonal/24.1+vec2(.52,.17)).rgb;
      vec3 grass = mix(turf,blades,.22 + .45*nearDetail);
      vec3 earth = texture2D(uSoil,diagonal/12.7).rgb;
      vec3 luma = vec3(.24,.64,.12);
      float moisture = smoothstep(.24,.76,region.r);
      float worn = smoothstep(.53,.86,region.b)*(1.0-moisture);
      float autumn = smoothstep(-.075,.070,uSeasonColor.r-uSeasonColor.g);
      float leafLuma = dot(grass,luma);
      vec3 meadowTint = mix(vec3(.57,.91,.42),vec3(.84,.82,.46),autumn);
      vec3 greenTint = mix(vec3(.43,.76,.37),vec3(.66,.70,.35),autumn);
      grass = mix(grass,vec3(leafLuma),.76)*meadowTint*1.63;
      grass *= mix(vec3(1.10,1.03,.88),vec3(.62,.83,.78),moisture);
      grass = mix(grass,earth*vec3(.83,.74,.52),worn*.48);

      float meadow = smoothstep(.08,.21,zone.g);
      float straw = smoothstep(.275,.394,zone.g);
      float tilled = smoothstep(.46,.595,zone.g);
      float gravel = smoothstep(.645,.755,zone.g);
      float paving = smoothstep(.825,.954,zone.g);
      float crop = smoothstep(.20,.81,region.g);
      vec3 pasture = vec3(leafLuma)*greenTint*(1.31+.41*crop);
      vec3 stubble = mix(earth,vec3(dot(earth,luma)),.63)*vec3(1.61,1.30,.67);
      vec3 loam = earth*vec3(.73,.61,.49);
      vec3 field = mix(mix(pasture,stubble,straw),loam,tilled);
      float transverse = mix(p.x*.82+p.y*.23,p.y*.82-p.x*.28,straw*(1.0-tilled));
      float row = transverse*2.20+.19*sin(p.y*.11);
      float rowContrast = 1.0-smoothstep(.38,2.45,fwidth(row));
      float rows = sin(row)*rowContrast;
      float windrow = transverse*.73+.29*sin(p.y*.06);
      float sheaves = smoothstep(.62,.96,cos(windrow))*(1.0-smoothstep(.22,1.5,fwidth(windrow)));
      float wheel = abs(abs(fract(transverse/17.0+.32)*17.0-8.5)-.76);
      float wheelWidth = max(.16,fwidth(transverse));
      float wheelPath = (1.0-smoothstep(.18,.18+wheelWidth,wheel))*(1.0-smoothstep(.31,1.7,wheelWidth));
      field *= .91+.16*crop+(.052+.065*tilled)*rows+straw*(1.0-tilled)*.23*sheaves;
      field = mix(field,earth*.64,wheelPath*(.24+.18*(1.0-straw)));
      vec3 snow = mix(vec3(.47,.54,.57),vec3(.75,.82,.85),region.b);
      grass = mix(grass,snow,uSnow*(.63+.28*region.r));
      field = mix(field,snow,uSnow*(.52+.28*region.r));

      vec3 pavingPhoto = texture2D(uPaving,diagonal/7.7).rgb;
      vec3 concrete = mix(pavingPhoto,vec3(dot(pavingPhoto,luma)),.47)*(.82+.18*region.b);
      vec3 asphaltPhoto = texture2D(uRoad,p/10.5).rgb;
      vec3 asphalt = mix(asphaltPhoto,vec3(dot(asphaltPhoto,luma)),.57)*(.74+.19*region.r);
      float wet = uRain*(.27+.70*moisture);
      asphalt *= 1.0-.32*wet;
      concrete *= 1.0-.17*wet;
      float aggregate = dot(asphaltPhoto,luma)*.61+dot(earth,luma)*.39;
      vec3 dirt = mix(earth,vec3(aggregate)*vec3(1.50,1.24,.88),.55)*(.94+.19*region.b);
      dirt = mix(dirt,snow,uSnow*(.20+.24*region.g));
      vec3 land = mix(mix(mix(grass,field,meadow),dirt,gravel),concrete,paving);
      float shoulder = 4.0*zone.r*(1.0-zone.r);
      float wheelPolish = (1.0-smoothstep(.40,.88+dxz.x,abs(abs(p.x)-2.0)))*(1.0-smoothstep(.5,2.5,dxz.x));
      asphalt *= 1.0-wheelPolish*(.085+.09*wet);
      land = mix(land,asphalt,zone.r);
      land = mix(land,dirt,shoulder*.42);
      float period = p.y < 450.0 ? 13.0 : 46.0;
      float dashEdge = abs(fract(p.y/period+.5)-.5)*period;
      float dash = 1.0-smoothstep(period*.18,period*.18+max(dxz.y,.09),dashEdge);
      float stripe = 1.0-smoothstep(.12,.12+max(dxz.x,.045),abs(p.x));
      stripe *= zone.r*dash*(1.0-smoothstep(.29,1.12,max(dxz.x,dxz.y*.20)));
      land = mix(land,vec3(.55,.53,.44),stripe*(.56+.26*region.b));

      vec2 ripple = p*vec2(.39,.71) + vec2(.52,-.36)*uTime;
      float ripplePhase = ripple.y + .92*sin(ripple.x*.32) + .41*sin(ripple.x);
      float rippleDetail = 1.0-smoothstep(.32,1.55,fwidth(ripplePhase));
      float waterWave = (.67*sin(ripplePhase)+.33*sin(1.86*ripplePhase+.17*ripple.x))*rippleDetail;
      vec3 toEye = normalize(vec3(cameraPosition.x-p.x,cameraPosition.y+.12,cameraPosition.z-p.y));
      float grazing = pow(1.0-clamp(toEye.y,0.0,1.0),2.6);
      vec3 water = uWaterColor*(.64+.18*region.r+.085*waterWave);
      water = mix(water,uWaterColor*vec3(1.46,1.53,1.59),grazing*(.50+.18*waterWave));
      diffuseColor.rgb *= mix(land,water,zone.b);
      float surfaceRoughness = mix(mix(.95,.80-.26*wet,paving),.90-.51*wet,zone.r);
      surfaceRoughness = mix(surfaceRoughness,.26+.12*uRain,zone.b);
      float reliefHeight = mix(dot(mix(blades,earth,meadow),luma)*.17*(1.0-.65*uSnow),dot(pavingPhoto,luma)*.045,paving);
      reliefHeight = mix(reliefHeight,dot(asphaltPhoto,luma)*.034,zone.r);
      reliefHeight = mix(reliefHeight,waterWave*.065,zone.b)*nearDetail;
    `)
    .replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor = surfaceRoughness;
    `)
    .replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 groundDx=dFdx(-vViewPosition),groundDy=dFdy(-vViewPosition);
      vec3 across=cross(groundDy,normal),along=cross(normal,groundDx);
      float det=dot(groundDx,across);
      vec3 slope=(across*dFdx(reliefHeight)+along*dFdy(reliefHeight))*(sign(det)/max(abs(det),.00001));
      normal=normalize(normal-slope/max(length(slope)/.31,1.0));
    `);
};

function terrainMesh(parent, name, start, end) {
  const depth = end - start;
  const geometry = new THREE.PlaneGeometry(LAND.width, depth, LAND.columns, Math.ceil(depth / 19));
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, 0, (start + end) / 2);
  const positions = geometry.attributes.position;
  const normals = geometry.attributes.normal;
  const normal = V();
  for (let i = 0; i < positions.count; i++) {
    const x = positions.getX(i), z = positions.getZ(i);
    positions.setY(i, terrainHeight(x,z));
    normal.set(terrainHeight(x-2,z)-terrainHeight(x+2,z),4,terrainHeight(x,z-2)-terrainHeight(x,z+2)).normalize();
    normals.setXYZ(i,normal.x,normal.y,normal.z);
  }
  const surface = mesh(geometry, groundMat, parent);
  surface.name = name;
  surface.castShadow = false;
  if(start===LAND.near) addFieldDetails(parent,start,end);
  return surface;
}

function createRouteTerrain(parent) {
  const group = new THREE.Group();
  group.name = 'approach-ground';
  parent.add(group);
  for (let z = LAND.join; z < LAND.far; z += 1500) {
    terrainMesh(group, 'Ландшафт маршрута', z, Math.min(z + 1500, LAND.far));
  }
  addFieldDetails(parent,LAND.join,LAND.far);
  return group;
}

let marginPrototypes;
function makeMarginPrototypes() {
  const atlas=artTexture('field-margin');
  const material=new THREE.MeshStandardMaterial({map:atlas,vertexColors:true,side:THREE.DoubleSide,roughness:.95});
  material.onBeforeCompile=shader=>{
    shader.uniforms.fieldSnow=groundUniforms.uSnow;
    shader.uniforms.fieldTime=groundUniforms.uTime;
    shader.vertexShader='varying float fieldUp;\nuniform float fieldTime;\n'+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      fieldUp=normal.y;
      #ifdef USE_INSTANCING
        float bend=smoothstep(.14,.4,color.g-color.r)*pow(clamp(position.y,0.0,1.3),1.4);
        vec2 clump=instanceMatrix[3].xz;
        transformed.x+=bend*(.068*sin(fieldTime*1.7+dot(clump,vec2(.21,.13)))+.036*sin(fieldTime*3.5+clump.y*.37));
      #endif
    `);
    shader.fragmentShader='varying float fieldUp;\nuniform float fieldSnow;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.65,.73,.77),fieldSnow*smoothstep(.34,.97,fieldUp)*.85);
    `);
  };

  function builder() {
    const positions=[],colors=[],uvs=[],indices=[];
    function vertex(x,y,z,slot,u,v,color) {
      positions.push(x,y,z);
      colors.push(...color);
      uvs.push((slot%2+.02+.96*u)*.5,(Number(slot<2)+.02+.96*v)*.5);
      return positions.length/3-1;
    }
    function finish() {
      const geometry=new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
      geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
      geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
      geometry.setIndex(indices);
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();
      return geometry;
    }
    return {vertex,indices,finish};
  }

  // Axial bevels, flattened contact patch and a separate rolled end on each side.
  const bale=builder(), facets=22;
  const rings=[[-.87,.66],[-.83,.764],[-.75,.814],[-.43,.831],[.44,.823],[.76,.806],[.83,.754],[.87,.665]];
  for(let row=0;row<rings.length;row++) {
    const [x,radius]=rings[row];
    for(let i=0;i<=facets;i++) {
      const a=i/facets*Math.PI*2;
      const r=radius*(1+.015*Math.sin(3*a+.4)+.008*Math.sin(7*a+.7));
      const y=Math.max(-.768,r*Math.sin(a))+.765;
      const shade=.69+.31*Math.min(1,y/.72);
      const j=bale.vertex(x,y,r*Math.cos(a),0,i/facets,(x+.87)/1.74,[shade,shade*.99,shade*.95]);
      if(row<rings.length-1 && i<facets) {
        const n=j+facets+1;
        bale.indices.push(j,n,j+1,j+1,n,n+1);
      }
    }
  }
  for (const side of [-1,1]) {
    const center=bale.vertex(side*.86,.765,0,1,.5,.5,[.97,.95,.87]);
    for (let i=0;i<=facets;i++) {
      const a=i/facets*Math.PI*2, sy=Math.sin(a),sz=Math.cos(a);
      const shade=.83+.09*(1+sy);
      const j=bale.vertex(side*.87,.765+.665*sy,.665*sz,1,.5+.47*sz,.5+.47*sy,[shade,shade,shade]);
      if(i>0) bale.indices.push(center,side<0?j-1:j,side<0?j:j-1);
    }
  }

  const rock=new THREE.SphereGeometry(1,10,6),pos=rock.attributes.position,uv=rock.attributes.uv;
  const rockColors=[];
  for(let i=0;i<pos.count;i++) {
    const x=pos.getX(i),y=pos.getY(i),z=pos.getZ(i);
    const lump=.92+.085*Math.sin(x*5+y*7)+.061*Math.sin(z*8-x*3+y);
    pos.setXYZ(i,lump*x*(1.11+.12*y),y*.64*lump+.22, z*lump*.82+.13*y);
    uv.setXY(i,.014+uv.getX(i)*.473,.014+uv.getY(i)*.473);
    const light=.72+.22*THREE.MathUtils.smoothstep(y,-.52,.73);
    rockColors.push(light,light,light*.95);
  }
  rock.setAttribute('color',new THREE.Float32BufferAttribute(rockColors,3));
  rock.computeVertexNormals();
  rock.computeBoundingSphere();

  const fence=builder();
  function timber(a,b,base,top,sides) {
    const normal=b.clone().sub(a).normalize();
    const cross=V().crossVectors(normal,Math.abs(normal.z)<.8?V(0,0,1):V(0,1,0)).normalize();
    const across=V().crossVectors(normal,cross);
    const first=fence.vertex(...a.toArray(),3,.5,.5,[.68,.69,.65])+1;
    for (let end=0;end<2;end++) for(let i=0;i<=sides;i++) {
      const theta=i/sides*Math.PI*2+.3, r=end?top:base;
      const p=(end?b:a).clone().addScaledVector(cross,r*Math.cos(theta)).addScaledVector(across,r*Math.sin(theta));
      const foot=.64+.31*Math.min(1,p.y/.42);
      fence.vertex(p.x,p.y,p.z,3,.04+.91*i/sides,end?.95:.04,[foot,foot,foot]);
    }
    const last=first+sides+1;
    for(let i=0;i<sides;i++) {
      const j=first+i,n=last+i;
      fence.indices.push(j,j+1,n,n,j+1,n+1);
      if(i>0 && i<sides-1) fence.indices.push(last,last+i,last+i+1);
    }
  }
  timber(V(-1.57,-.14,.01),V(-1.51,1.18,-.035),.092,.073,6);
  timber(V(1.56,-.15,-.05),V(1.62,1.10,.015),.087,.066,6);
  timber(V(-1.60,.86,.01),V(1.63,.77,-.015),.059,.051,5);
  timber(V(-1.59,.41,-.03),V(1.61,.46,-.02),.046,.045,5);

  // Solid, pointed three-dimensional blades. The thicker seed heads remain readable on a bank.
  const grass=builder(), random=fieldRandom(416);
  for(let i=0;i<26;i++) {
    const theta=random()*Math.PI*2, radius=Math.sqrt(random())*.46;
    const x=Math.cos(theta)*radius,z=Math.sin(theta)*radius;
    const dx=Math.cos(theta+.41),dz=Math.sin(theta+.41);
    const height=.37+random()*.55, reach=.10+random()*.29, width=.025+random()*.045;
    const dry=i%5===0, shade=.76+.23*random();
    const root=[.25,.48,.16],mid=dry?[.93,1.01,.53]:[.44*shade,.96*shade,.29*shade],tip=dry?[1.35,1.19,.64]:[.80,1.12,.41];
    const a=grass.vertex(x-width*dz,-.04,z+width*dx,3,.72,.15,root);
    grass.vertex(x+width*dz,-.04,z-width*dx,3,.78,.15,root);
    const bx=x+dx*reach*.40,bz=z+dz*reach*.40;
    grass.vertex(bx-width*.65*dz,height*.66,bz+width*.65*dx,3,.72,.52,mid);
    grass.vertex(bx+width*.65*dz,height*.69,bz-width*.65*dx,3,.78,.51,mid);
    grass.vertex(bx+dx*.022,height*.72,bz+dz*.022,3,.75,.56,mid);
    grass.vertex(x+dx*reach,height,z+dz*reach,3,.78,.85,tip);
    grass.indices.push(a,a+1,a+4,a,a+4,a+2,a+1,a+3,a+4,a+2,a+4,a+5,a+4,a+3,a+5);
  }
  return {material, geometries:{bale:bale.finish(),rock,fence:fence.finish(),grass:grass.finish()}};
}

function addFieldDetails(parent,start,end) {
  if (!marginPrototypes) marginPrototypes=makeMarginPrototypes();
  const {material,geometries}=marginPrototypes;
  const batches=new Map(), transform=new THREE.Object3D(),random=fieldRandom(start+2741);
  const names={bale:'Рулоны сена',rock:'Валуны',fence:'Изгороди',grass:'Травы межи'};
  function place(kind,x,z,sx,sy,sz,yaw) {
    if(z<start||z>=end) return;
    const cell=kind==='grass'?160:360;
    const key=kind+':'+Math.floor(z/cell)+':'+Math.floor(x/cell);
    let batch=batches.get(key);
    if(!batch) {batch={kind,matrices:[]};batches.set(key,batch);}
    transform.position.set(x,terrainHeight(x,z)-.035,z);
    transform.rotation.set(0,yaw,0);
    transform.scale.set(sx,sy,sz);
    transform.updateMatrix();
    batch.matrices.push(transform.matrix.clone());
  }
  for(const field of fieldParcels) {
    if(field.z<start||field.z>=end||field.settled||Math.abs(field.x)>462) continue;
    const side=Math.sign(field.x), nearField=Math.abs(field.x)<110;
    // Keep furnishing outside the developed sites while allowing cultivated ground to meet their aprons.
    if(field.z<60 && Math.abs(field.x)<257) continue;
    if(field.z>1350&&[14355,11070,5660,1360].some(z=>Math.abs(z-field.z)<112))continue;
    const marginX=field.x-side*(field.width*.5-4);
    if (field.variety===1) {
      const count=nearField?5:6+Math.floor(random()*8);
      for(let i=0;i<count;i++) {
        const x=field.x+(random()-.5)*field.width*.74,z=field.z+(random()-.5)*field.length*.72;
        const scale=.81+random()*.42;
        place('bale',x,z,scale*(.92+random()*.18),scale,scale,field.yaw+.48+(random()-.5)*1.0);
      }
    }
    if(random()<.43||nearField) {
      const n=nearField?6:6+Math.floor(random()*13), z=field.z-field.length*.43;
      for(let i=0;i<n;i++) {
        const x=marginX+side*i*3.14;
        place('fence',x,z+Math.sin(i*.26)*.15,1,.90+random()*.17,1,Math.sin(i*.26)*.034);
      }
    }
    const borderCount=6+Math.floor(random()*9);
    for(let i=0;i<borderCount;i++) {
      const z=field.z+(random()-.5)*field.length*.86,x=marginX+(random()-.5)*3.7;
      const scale=.58+random()*.79;
      place('grass',x,z,scale*1.72,scale,scale*1.72,random()*6.28);
      if(field.variety===2 && i%3===0) place('rock',x+1,z+.5,scale*1.48,scale*.70,scale,random()*6.28);
    }
  }
  if(start<0) {
    for(const [cx,cz,run] of [[-13,6,13],[13,-21,16],[-13,45,8],[15,83,14],[-28,100,9],[48,-141,22],[-35,-536,18],[68,-645,16]]) {
      for(let i=0;i<run;i++) {
        const x=cx+(random()-.5)*3.6,z=cz+i*(1+random()*.45);
        const scale=.49+random()*.72;
        place('grass',x,z,scale*1.5,scale,scale*1.5,random()*6.28);
        if(i%6===0) place('rock',x-1,z-1,scale*1.1,scale*.58,scale*.9,random()*6.28);
      }
    }
  } else {
    for(let z=750;z<LAND.far-200;z+=23+random()*32) {
      if(CITY_CENTERS.some(c=>Math.abs(c-z)<1025) || Math.abs(z-14610)<108)continue;
      const side=random()>.5?1:-1;
      for(let i=0;i<4;i++){
        const size=.56+random()*.82;
        place('grass',side*(10+random()*4),z+i*1.62,size*1.8,size,size*1.8,random()*6.28);
      }
    }
    for(const side of [-1,1]) for(let x=-472;x<473;x+=5+random()*9) {
      if(Math.abs(x)<28)continue;
      const bend=THREE.MathUtils.smoothstep(Math.abs(x),20,210);
      const bank=CITY_CENTERS[1]+bend*(9*Math.sin(x*.014)+10*Math.sin(x*.006-.5))+side*(69+random()*3);
      const scale=.81+random()*1.35;
      place('rock',x,bank,scale*1.5,scale*.69,scale,random()*6.28);
      for(let i=0;i<3;i++) place('grass',x+i*1.52,bank+side*2.4,scale*1.6,scale*.96,scale*1.6,random()*6.28);
    }
  }
  for(const {kind,matrices} of batches.values()) {
    const batch=new THREE.InstancedMesh(geometries[kind],material,matrices.length);
    batch.name=names[kind];
    matrices.forEach((m,index)=>batch.setMatrixAt(index,m));
    batch.instanceMatrix.needsUpdate=true;
    batch.castShadow=kind!=='grass' && !touch;
    batch.receiveShadow=true;
    batch.computeBoundingSphere();
    const bounds=batch.boundingSphere,center=bounds.center;
    const reach={grass:touch?72:112,rock:220,bale:410,fence:330}[kind];
    const patch=makeDistanceGroup(batch,new THREE.Group(),reach+bounds.radius);
    patch.position.copy(center);batch.position.copy(center).multiplyScalar(-1);
    parent.add(patch);
  }
}

// The baked CubeUV atlases contain the complete roughness chain used by MeshStandardMaterial.
// Keep the neutral placeholder at the final dimensions so texture decode never changes shader defines.
const reflectionFallback = document.createElement('canvas');
reflectionFallback.width = 384;
reflectionFallback.height = 512;
const reflectionContext = reflectionFallback.getContext('2d');
reflectionContext.fillStyle = '#929a99';
reflectionContext.fillRect(0,0,reflectionFallback.width,reflectionFallback.height);

function reflectionMap(name) {
  const texture = artTexture('reflect-' + name);
  if (texture.mapping === THREE.CubeUVReflectionMapping) return texture;
  texture.mapping = THREE.CubeUVReflectionMapping;
  texture.wrapS = texture.wrapT = THREE.ClampToEdgeWrapping;
  texture.minFilter = texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = 1;
  if (texture.image === texturePlaceholder) texture.image = reflectionFallback;
  texture.needsUpdate = true;
  return texture;
}

const cloudMap = artTexture('cloud-layers');
cloudMap.colorSpace = THREE.NoColorSpace;
cloudMap.wrapT = THREE.ClampToEdgeWrapping;
const frontMap = artTexture('cloud-front');
frontMap.colorSpace = THREE.NoColorSpace;
frontMap.wrapT = THREE.ClampToEdgeWrapping;
const horizonMap = artTexture('ridge-profile');
horizonMap.colorSpace = THREE.NoColorSpace;
horizonMap.anisotropy = 1;
const starMap = artTexture('star-field');
starMap.wrapT = THREE.ClampToEdgeWrapping;
const skyUniforms = {
  zenith: {value:new THREE.Color()}, horizon: {value:new THREE.Color()},
  cloudLight: {value:new THREE.Color()}, cloudShade: {value:new THREE.Color()},
  sunTint: {value:new THREE.Color()}, sunDir: {value:V(0,1,0)},
  daylight: {value:0}, night: {value:0}, overcast: {value:0}, mist: {value:0},
  drift: {value:new THREE.Vector2()}, cloudsReady: {value:0}, frontReady: {value:0}, starsReady: {value:0},
  cloudMap: {value:cloudMap}, frontMap: {value:frontMap}, ridgeMap: {value:horizonMap}, starMap: {value:starMap}
};
const sky = new THREE.Mesh(new THREE.SphereGeometry(1,32,16), new THREE.ShaderMaterial({
  side:THREE.BackSide, depthWrite:false, toneMapped:false, uniforms:skyUniforms,
  vertexShader:`
    varying vec3 viewRay;
    void main() {
      viewRay = position;
      vec4 clip = projectionMatrix * modelViewMatrix * vec4(position,1.0);
      gl_Position = clip.xyww;
    }`,
  fragmentShader:`
    varying vec3 viewRay;
    uniform vec3 zenith,horizon,cloudLight,cloudShade,sunTint,sunDir;
    uniform float daylight,night,overcast,mist,cloudsReady,frontReady,starsReady;
    uniform vec2 drift;
    uniform sampler2D cloudMap,frontMap,ridgeMap,starMap;
    void main() {
      vec3 ray = normalize(viewRay);
      float elevation = ray.y;
      float height = max(elevation,0.0);
      float rim = 1.0 - smoothstep(.04,.46,height);
      float toSun = max(dot(ray,sunDir),0.0);
      float bearing = atan(ray.z,ray.x) * .15915494 + .5;
      vec3 skyColor = mix(horizon,zenith,pow(height,.44));
      float haze = pow(toSun,5.0) * rim * (1.0 - overcast*.92) * (1.0-night*.88);
      skyColor += sunTint * haze * .23;

      // The two panoramas store opacity along each ray through a volume, plus the baked
      // scattering for a grazing and an overhead sun. Keep this draw constant-cost on phones.
      float skyLatitude = asin(clamp(height,0.0,1.0))*.63661977;
      vec2 angularUV = vec2(bearing,skyLatitude);
      vec2 motion = vec2(drift.x,drift.y*sin(bearing*6.28318)*(1.0-height));
      vec3 clouds = texture2D(cloudMap,angularUV+motion).rgb;
      vec3 front = texture2D(frontMap,angularUV+motion*.64).rgb;
      vec3 bank = mix(clouds,front,overcast*frontReady);
      float cover = bank.r*cloudsReady*smoothstep(-.002,.065,height);
      float transmission = smoothstep(.16,.85,mix(bank.g,bank.b,daylight));
      vec3 cloudColor = mix(cloudShade,cloudLight,transmission);
      cloudColor = mix(horizon,cloudColor,(.63+.37*smoothstep(.03,.40,height))*(1.0-mist*.51));
      float rimLight = cover*(1.0-cover)*2.8*pow(toSun,8.0)*(1.0-overcast);
      cloudColor += sunTint*rimLight*(.48-night*.45);
      skyColor = mix(skyColor,cloudColor,cover);

      // A small photographic stellar field survives mip filtering when the camera moves.
      if (night>.5) {
        vec3 stars = texture2D(starMap,angularUV).rgb;
        skyColor += stars*.48*starsReady*smoothstep(.13,.39,height)*(1.0-cover)*(1.0-cover)*(1.0-mist);
      }
      float sunAngle = length(ray - sunDir);
      float feather = max(fwidth(sunAngle),.00042);
      float disc = 1.0-smoothstep(.0061-feather,.0061+feather,sunAngle);
      float halo = exp(-sunAngle*21.0)*.30 + exp(-sunAngle*66.0)*.28;
      float throughClouds = (1.0-cover*.96)*(1.0-overcast*.95)*(1.0-mist*.85);
      skyColor += sunTint*throughClouds*(disc*(1.8-night*1.04)+halo*(1.0-night*.84));

      // Low-relief silhouettes beyond the playable terrain, with an extinction layer
      // between ridges. The bottom of the dome meets the game's exponential fog exactly.
      vec2 profile = texture2D(ridgeMap,vec2(bearing,.5)).rg;
      float aa = max(fwidth(elevation)*.80,.00065);
      float farRidge = 1.0-smoothstep(.008+profile.r*.045-aa,.008+profile.r*.045+aa,elevation);
      float nearRidge = 1.0-smoothstep(.002+profile.g*.027-aa,.002+profile.g*.027+aa,elevation);
      skyColor = mix(horizon,skyColor,smoothstep(.004,.09,elevation));
      float relief = smoothstep(-.004,.011,elevation)*(1.0-mist*.93)*(1.0-overcast*.35);
      skyColor = mix(skyColor,horizon*vec3(.73,.80,.88),farRidge*relief);
      skyColor = mix(skyColor,horizon*vec3(.51,.64,.69),nearRidge*relief);
      gl_FragColor = vec4(skyColor,1.0);
      #include <colorspace_fragment>
    }`
}));
sky.name = 'Небо и дальний горизонт';
sky.frustumCulled = false;
sky.renderOrder = 1000;
scene.add(sky);

// A single instanced draw. Each drop wraps around the camera in world coordinates,
// so drops move past the aircraft instead of travelling with it.
const weatherGeometry = new THREE.InstancedBufferGeometry();
weatherGeometry.setAttribute('position', new THREE.Float32BufferAttribute([
  -1,-1,0, 1,-1,0, -1,1,0, 1,1,0
],3));
weatherGeometry.setIndex([0,1,2,2,1,3]);
weatherGeometry.instanceCount = touch ? 540 : 860;
const weatherSeeds = new Float32Array(weatherGeometry.instanceCount*3);
for (let i=0;i<weatherSeeds.length;i++) weatherSeeds[i]=Math.random();
weatherGeometry.setAttribute('seed',new THREE.InstancedBufferAttribute(weatherSeeds,3));
const weatherUniforms = {
  time: {value:0}, snow: {value:0}, tint: {value:new THREE.Color()},
  opacity: {value:.45}, pixelsPerNdc: {value:1}
};
const precipitation = new THREE.Mesh(weatherGeometry,new THREE.ShaderMaterial({
  uniforms:weatherUniforms, transparent:true, depthWrite:false, toneMapped:false,
  vertexShader:`
    attribute vec3 seed;
    varying vec2 corner;
    varying float fade;
    uniform float time,snow,pixelsPerNdc;
    void main() {
      vec3 span = vec3(104.0,52.0,104.0);
      vec3 wind = mix(vec3(4.8,-35.0,1.4),vec3(1.25,-2.2,.38),snow);
      vec3 path = seed*span + wind*time*(.85+.26*seed.z);
      path.xz += snow*vec2(sin(time*.94+seed.x*37.0),cos(time*.7+seed.y*31.0))*.63;
      vec3 localPos = mod(path-cameraPosition+span*.5,span)-span*.5;
      vec4 mv = viewMatrix*vec4(cameraPosition+localPos,1.0);
      vec2 slope = (viewMatrix*vec4(normalize(wind),0.0)).xy;
      vec2 axis = mix(slope,vec2(0.0,1.0),snow);
      axis = normalize(axis+vec2(0.0001));
      vec2 sideways = vec2(axis.y,-axis.x);
      float pixelWorld = max(-mv.z,.2)/max(1.0,pixelsPerNdc*projectionMatrix[1][1]);
      float radius = max(pixelWorld*.65,mix(.012,.042+.018*seed.x,snow));
      float lengthwise = mix(max(pixelWorld*2.0,.32+.22*seed.y)*max(.16,length(slope)),radius*1.16,snow);
      mv.xy += sideways*position.x*radius + axis*position.y*lengthwise;
      gl_Position = projectionMatrix*mv;
      corner = position.xy;
      float edge = (1.0-smoothstep(20.0,51.0,length(localPos.xz)))*(1.0-smoothstep(19.0,26.0,abs(localPos.y)));
      fade = edge*smoothstep(.55,2.8,-mv.z)*(.65+.35*seed.z);
    }`,
  fragmentShader:`
    varying vec2 corner;
    varying float fade;
    uniform float snow,opacity;
    uniform vec3 tint;
    void main(){
      float shape = 1.0-smoothstep(.48,1.0,length(corner));
      float alpha = shape*fade*opacity*mix(.77+.23*corner.y,1.0,snow);
      if(alpha < .007) discard;
      gl_FragColor=vec4(tint,alpha);
      #include <colorspace_fragment>
    }`
}));
precipitation.name = 'Осадки';
precipitation.frustumCulled = false;
precipitation.renderOrder = 3;
scene.add(precipitation);

function setAtmosphere(night,day,rain,fog,winter) {
  const storm = rain || fog;
  const haze = night ? (storm ? 0x344550 : 0x26394b) : fog ? 0xa4b0b1 : rain ? 0x87999e : day ? 0x9ebaca : 0xb39382;
  scene.fog.color.setHex(haze);
  // The far ridge is still extinguished at the camera clip plane, while the middle
  // distance stays legible in clear air. Dense weather keeps its short sightline.
  scene.fog.density = fog ? .010 : rain ? .00385 : night ? .0032 : day ? .00129 : .00148;
  skyUniforms.horizon.value.copy(scene.fog.color);
  skyUniforms.zenith.value.setHex(night ? 0x0a1429 : storm ? 0x486473 : day ? 0x286aa0 : 0x364f6e);
  skyUniforms.cloudLight.value.setHex(night ? 0x475365 : storm ? 0xd0d3cf : day ? 0xf2f3eb : 0xe9b692);
  skyUniforms.cloudShade.value.setHex(night ? 0x1a2638 : storm ? 0x647681 : day ? 0x758c9d : 0x666f80);
  skyUniforms.sunTint.value.setHex(night ? 0xd3deeb : day ? 0xffeed2 : 0xffc390);
  skyUniforms.daylight.value = day ? 1 : night ? .48 : 0;
  skyUniforms.night.value = night ? 1 : 0;
  skyUniforms.overcast.value = rain ? 1 : fog ? .76 : 0;
  skyUniforms.mist.value = fog ? 1 : rain ? .37 : 0;

  sunOffset.set(-100,night ? 94 : day ? 149 : 41,-130);
  skyUniforms.sunDir.value.copy(sunOffset).normalize();
  shadowRight.crossVectors(V(0,1,0),sunOffset).normalize();
  shadowUp.crossVectors(sunOffset,shadowRight).normalize();
  sun.color.setHex(night ? 0xaec5eb : storm ? 0xcfdbea : day ? 0xffedce : 0xffb784);
  sun.intensity = night ? (storm ? .32 : .79) : fog ? .90 : rain ? .78 : day ? 3.12 : 2.87;
  hemisphere.color.setHex(night ? 0x849aba : storm ? 0xd2e0e8 : day ? 0xb3d1ed : 0xb5c7df);
  hemisphere.groundColor.setHex(night ? 0x394851 : winter ? 0xa7b4c3 : 0x596241);
  hemisphere.intensity = night ? .61 : storm ? 1.39 : 1.02;
  fill.color.setHex(night ? 0x8aa2c5 : 0xc5dbed);
  fill.intensity = night ? .14 : storm ? .24 : .23;
  renderer.toneMappingExposure = night ? 1.10 : rain ? 1.06 : day ? 1.00 : 1.08;
  scene.environment = reflectionMap(night ? 'night' : storm ? 'overcast' : day ? 'clear' : 'dusk');
  scene.environmentIntensity = night ? .38 : storm ? .78 : .70;

  precipitation.visible = rain || winter;
  weatherUniforms.snow.value = winter ? 1 : 0;
  weatherUniforms.tint.value.setHex(night ? 0xa0b9d5 : winter ? 0xf1f2ea : 0xb6c7cf);
  weatherUniforms.opacity.value = winter ? (rain ? .73 : .47) : .41;
}

function updateAtmosphere(dt,time) {
  sky.position.copy(camera.position);
  skyUniforms.drift.value.x -= dt*(.00012+.000018*env.wind);
  skyUniforms.drift.value.y -= dt*.000011;
  if (cloudMap.image.width>1) skyUniforms.cloudsReady.value = Math.min(1,skyUniforms.cloudsReady.value+dt*1.4);
  if (frontMap.image.width>1) skyUniforms.frontReady.value = Math.min(1,skyUniforms.frontReady.value+dt*1.4);
  if (starMap.image.width>1) skyUniforms.starsReady.value = Math.min(1,skyUniforms.starsReady.value+dt*1.4);
  if (precipitation.visible) {
    weatherUniforms.time.value = time;
    weatherUniforms.pixelsPerNdc.value = innerHeight*renderer.getPixelRatio()*.5;
  }
}

function cyl(parent,r1,r2,h,x,y,z,material=MAT.steel,segments=20){return mesh(new THREE.CylinderGeometry(r1,r2,h,segments),material,parent,x,y,z);}
function ball(parent,r,x,y,z,material=MAT.steel,sx=1,sy=1,sz=1){const m=mesh(new THREE.SphereGeometry(r,20,12),material,parent,x,y,z);m.scale.set(sx,sy,sz);return m;}
function torus(parent,r,t,x,y,z,material=MAT.steel){return mesh(new THREE.TorusGeometry(r,t,6,36),material,parent,x,y,z);}
function beam(parent,a,b,r,material=MAT.steel){const v=b.clone().sub(a);const m=cyl(parent,r,r,v.length(),0,0,0,material,10);m.position.copy(a).add(b).multiplyScalar(.5);m.quaternion.setFromUnitVectors(V(0,1,0),v.normalize());return m;}
function roundedShape(w,h,r){const s=new THREE.Shape();const x=-w/2,y=-h/2;r=Math.min(r,w/2,h/2);s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);return s;}
function block(parent,w,h,d,x,y,z,material=MAT.olive,r=.12){const g=new THREE.ExtrudeGeometry(roundedShape(w,h,r),{depth:d,bevelEnabled:true,bevelSize:r*.25,bevelThickness:r*.25,bevelSegments:2,steps:1,curveSegments:4});g.translate(0,0,-d/2);return mesh(g,material,parent,x,y,z);}
function wing(parent,points,thickness,material=MAT.wing,y=0){const s=new THREE.Shape();s.moveTo(points[0][0],points[0][1]);for(let i=1;i<points.length;i++)s.lineTo(points[i][0],points[i][1]);s.closePath();const g=new THREE.ExtrudeGeometry(s,{depth:thickness,bevelEnabled:true,bevelSize:.035,bevelThickness:.025,bevelSegments:2,curveSegments:2});const m=mesh(g,material,parent,0,y,0);m.rotation.x=Math.PI/2;return m;}
function lathe(parent,points,material,x=0,y=0,z=0,segments=32){return mesh(new THREE.LatheGeometry(points.map(p=>new THREE.Vector2(...p)),segments),material,parent,x,y,z);}
// Join static draws while keeping indexed vertices, UV seams and baked vertex colours.
function batchStatic(root,exclude=[]) {
  root.updateWorldMatrix(true,true);
  const excluded=new Set(exclude), buckets=new Map();
  function visit(object) {
    if(excluded.has(object)||object.isLOD||!object.visible)return;
    if(object.isMesh&&!object.isInstancedMesh&&!Array.isArray(object.material)) {
      const attrs=Object.keys(object.geometry.attributes).sort();
      const key=[object.material.uuid,object.castShadow,object.receiveShadow,...attrs].join('/');
      if(!buckets.has(key))buckets.set(key,[]);
      buckets.get(key).push(object);
    }
    object.children.forEach(visit);
  }
  visit(root);
  const inverse=root.matrixWorld.clone().invert();
  for(const objects of buckets.values()) {
    if(objects.length<2)continue;
    const layout=objects[0].geometry.attributes;
    const count=objects.reduce((total,object)=>total+object.geometry.attributes.position.count,0);
    const indexCount=objects.reduce((total,object)=>total+(object.geometry.index||object.geometry.attributes.position).count,0);
    const combined=new THREE.BufferGeometry();
    const ids=count>65535?new Uint32Array(indexCount):new Uint16Array(indexCount);
    for(const [name,attr] of Object.entries(layout))combined.setAttribute(name,new THREE.Float32BufferAttribute(new Float32Array(count*attr.itemSize),attr.itemSize));
    let base=0,cursor=0;
    for(const object of objects){
      const relative=new THREE.Matrix4().multiplyMatrices(inverse,object.matrixWorld);
      const geometry=object.geometry.clone().applyMatrix4(relative);
      const vertices=geometry.attributes.position.count,index=geometry.index;
      for(const [name,attr]of Object.entries(geometry.attributes)) {
        const output=combined.attributes[name].array,start=base*attr.itemSize;
        if(!attr.normalized)output.set(attr.array,start);
        else for(let i=0;i<vertices;i++)for(let j=0;j<attr.itemSize;j++)output[start+i*attr.itemSize+j]=attr.getComponent(i,j);
      }
      const size=index?index.count:vertices;
      for(let i=0;i<size;i++)ids[cursor++]=base+(index?index.getX(i):i);
      base+=vertices;geometry.dispose();object.removeFromParent();disposeModelPart(object);
    }
    combined.setIndex(new THREE.BufferAttribute(ids,1));
    combined.computeBoundingSphere();
    const merged=new THREE.Mesh(combined,objects[0].material);
    merged.castShadow=objects[0].castShadow;merged.receiveShadow=objects[0].receiveShadow;
    root.add(merged);
  }
}
function fuselage(parent,len,r,material=MAT.wing){const f=lathe(parent,[[0,-len*.52],[r*.6,-len*.49],[r,-len*.33],[r,len*.18],[r*.75,len*.34],[r*.4,len*.46],[0,len*.53]],material);f.rotation.x=-Math.PI/2;return f;}
function makeDrone(type) {
 if (type !== 'cruise' && type !== 'rocket') {
  const loiter = type === 'loiter';
  const g = artModel(loiter?'wing2':'quad',{width:loiter?4.7:2.7});
  g.userData.type = type;
  if (!loiter) {
    const friendly = type==='pilot' || type==='support';
    ball(g,.058,0,.35,.55,friendly?greenLampMat:redLampMat);
    if (type==='support') block(g,.32,.18,.55,0,-.38,-.34,MAT.olive,.04);
  }
  return g;
 }
 const g = new THREE.Group();
 g.userData.type = type;
 g.userData.props = [];
 if (type === 'cruise') {
  fuselage(g,5.1,.35,MAT.white);
  wing(g,[[0,-.6],[2.15,.35],[2.2,.7],[.25,.35],[-.25,.35],[-2.2,.7],[-2.15,.35]],.07,MAT.white);
  wing(g,[[0,1.3],[.95,2.3],[.95,2.5],[0,2.05],[-.95,2.5],[-.95,2.3]],.07,MAT.white,.05);
  const fin=wing(g,[[-.05,1.4],[.05,1.4],[.05,2.5],[-.05,2.5]],.85,MAT.white,.1);
  fin.rotation.z=.05; const intake=cyl(g,.18,.2,.65,0,-.3,.8,MAT.dark);intake.rotation.x=Math.PI/2;
  const exhaust=cyl(g,.18,.27,.15,0,0,2.6,MAT.black);exhaust.rotation.x=Math.PI/2;
 } else {
  fuselage(g,3.6,.16,MAT.olive);const band=cyl(g,.17,.17,.26,0,0,-.7,MAT.white);band.rotation.x=Math.PI/2;
  for(let i=0;i<4;i++){const fins=new THREE.Group();fins.rotation.z=i*Math.PI/2;g.add(fins);wing(fins,[[0,1.1],[.48,1.65],[.48,1.86],[0,1.65]],.035,MAT.olive);}
  const nozzle=cyl(g,.14,.11,.22,0,0,1.9,MAT.black);nozzle.rotation.x=Math.PI/2;
 }
 batchStatic(g);
 return g;
}
function makePlayerPlane() {
  return artModel('plane',{width:8.4});
}
function makeRouteHelicopter() {
  const helicopter = artModel('chopper',{depth:12.9});
  helicopter.name = 'Вертолёт-перехватчик';
  const lights = [];
  for (const [x,y,z,color,size] of [[0,1.22,1.45,0xff5c42,2.9],[-1.62,.06,-.36,0xff7147,1.35],[1.62,.06,-.36,0x87ec9c,1.35]]) {
    const marker = new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture,color,transparent:true,
      depthWrite:false,fog:false,blending:THREE.AdditiveBlending}));
    marker.position.set(x,y,z);
    marker.scale.set(size,size,1);
    helicopter.add(marker);
    lights.push(marker);
  }
  helicopter.userData.lights = lights;
  return helicopter;
}
const quadAircraft = makeDrone('pilot');
quadAircraft.scale.setScalar(1.45);
const planeAircraft = makePlayerPlane();
for (const aircraft of [quadAircraft, planeAircraft]) {
  aircraft.visible = false;
  scene.add(aircraft);
}
function makeTurret(pantsir=false) {
  const name = pantsir ? 'sam' : 'aa';
  const turret = artModel(name,{width:pantsir?3.48:4.35});
  const {pitch} = turret.userData.slots;
  let yaw = turret.userData.slots.yaw;
  if (!yaw) {
    yaw = new THREE.Group();
    pitch.parent.add(yaw);
    yaw.add(pitch);
    const radar = makeDish(turret,0,2.5,2.45,.61);
    radar.rotation.y = .45;
  }
  pitch.rotation.x = pantsir ? .33 : .38;
  turret.userData.yaw = yaw;
  turret.userData.pitch = pitch;
  turret.userData.ports = pantsir ? [V(.74,.23,-2.19)] :
    [-.253,.253].map(x=>V(x,.03,-2.65));
  return turret;
}
function makePickup() {
  return artModel('pickup',{depth:5.4});
}
function makeDish(parent,x,y,z,s=1){const g=new THREE.Group();g.position.set(x,y,z);g.scale.setScalar(s);parent.add(g);cyl(g,.1,.16,2,0,1,0,MAT.steel);const dish=mesh(new THREE.SphereGeometry(1.15,24,12,0,TAU,0,Math.PI*.4),MAT.sand,g,0,2.1,0);dish.rotation.x=.6;beam(g,V(0,2.1,0),V(0,3.3,.5),.035);ball(g,.1,0,3.3,.5,MAT.black);return g;}
function makeMLRS() {
  const launcher = artModel('mlrs',{depth:7.9});
  launcher.userData.slots.pitch.rotation.x = .59;
  return launcher;
}
function fence(parent,x,z,w,d){const corners=[V(x-w/2,0,z-d/2),V(x+w/2,0,z-d/2),V(x+w/2,0,z+d/2),V(x-w/2,0,z+d/2)];for(let e=0;e<4;e++){const a=corners[e],b=corners[(e+1)%4],count=Math.ceil(a.distanceTo(b)/6);for(let i=0;i<count;i++){const p=a.clone().lerp(b,i/count);cyl(parent,.065,.065,2.1,p.x,1.05,p.z,MAT.steel,6);}for(const y of [.7,1.8])beam(parent,a.clone().add(V(0,y,0)),b.clone().add(V(0,y,0)),.025,MAT.steel);}}
function tank(parent,x,z,r=5,h=7) {
  const reservoir = artModel('storage');
  reservoir.scale.set(r/3.2,h/5.6,r/3.2);
  reservoir.position.set(x,0,z);
  parent.add(reservoir);
  return reservoir;
}
function warehouse(parent,w=11,d=16) {
  const building = artModel('warehouse',{width:w,height:3+w*.5,depth:d});
  parent.add(building);
  return building;
}
const world = new THREE.Group();
const landscape = new THREE.Group();
landscape.name = 'Основной сектор';
scene.add(world,landscape);
terrainMesh(landscape,'terrain-hills',LAND.near,LAND.join);
const roadMat = new THREE.MeshStandardMaterial({ color: 0x777a75, map: artTexture('asphalt'), roughness: .94 });
for (const [x,z,w,d] of [[-52,-78,42,44],[53,-93,42,44],[-53,28,42,44],[55,25,42,44],[0,-395,205,170]]) {
  paintTerrain('paving',x,z,w,d);
}
for (const [x,z,w,d] of [[0,-32,15,240],[0,-30,210,11],[0,65,205,11],[0,-410,160,9],[0,-410,9,155]]) {
  paintTerrain('road',x,z,w,d);
}
const baseTrees = { pine: [], deciduous: [] };
for (let i=0; i<156; i++) {
  const angle = i * 2.39996;
  const radius = 139 + (i * 47 % 267);
  const x = Math.sin(angle) * radius, z = Math.cos(angle) * radius - 35;
  if (z < -240 && Math.abs(x) < 130) continue;
  baseTrees[i%4 === 0 ? 'deciduous' : 'pine'].push({ x, z, height: 6 + i%13*.61, yaw: angle });
}
for (const [species, positions] of Object.entries(baseTrees)) addTreeGrove(landscape, species, positions);
function makeGlowTexture(){const c=document.createElement('canvas');c.width=c.height=64;const x=c.getContext('2d'),g=x.createRadialGradient(32,32,0,32,32,32);g.addColorStop(0,'rgba(255,255,255,1)');g.addColorStop(.12,'rgba(255,255,255,.8)');g.addColorStop(.4,'rgba(255,255,255,.13)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,64,64);return new THREE.CanvasTexture(c);}
const glowTexture=makeGlowTexture();
const assets=[];
function makeAsset(type,name,x,z){const root=new THREE.Group();root.position.set(x,0,z);world.add(root);const g=new THREE.Group();root.add(g);
 if(type==='refinery'){
  tank(g,-8,0,5.6,8);tank(g,6,-5,4.4,9);tank(g,7,8,4.2,6);
  const hall=artModel('processworks');hall.position.z=-13;g.add(hall);
  fence(root,0,0,39,39);
 }else if(type==='power'){
  g.add(artModel('powerworks'));
  fence(root,0,0,40,42);
 }else if(type==='ammo'){
  const a=new THREE.Group();a.position.set(-6,0,-1);a.rotation.y=.05;g.add(a);warehouse(a,10,22);
  const b=new THREE.Group();b.position.set(7,0,2);g.add(b);warehouse(b,9,19);
  for(let i=0;i<5;i++)block(g,1.2,.8,1.8,-10+i*3,.5,14,MAT.sand,.1);fence(root,0,0,38,39);
 }else{
  g.add(artModel('hq',{width:24,height:7.4,depth:14}));
  makeDish(g,-6,7.2,0,1.13);
  block(g,4,1.2,3,5,7.7,1,MAT.olive,.1);
  beam(g,V(9,5.9,2),V(9,17,2),.07);for(let y=7;y<17;y+=2)beam(g,V(8.2,y,2),V(9.8,y,2),.04);
  ball(g,.11,9,17,2,redLampMat);fence(root,0,0,38,32);
 }
 const a={type,name,root,model:g,hp:100,maxHp:100,radius:20,destroyed:false,origin:V(x,5,z),fireTimer:0};assets.push(a);return a;
}
makeAsset('refinery','НПЗ',-52,-78);makeAsset('power','ЭЛЕКТРОСТАНЦИЯ',53,-93);makeAsset('ammo','СКЛАД БК',-53,28);makeAsset('hq','КОМАНДНЫЙ ШТАБ',55,25);
const staticTurret=makeTurret();staticTurret.position.set(0,0,26);world.add(staticTurret);staticTurret.userData.yaw.rotation.y=-.4;
const pickup=makePickup();pickup.position.set(18,0,49);pickup.rotation.y=-.3;world.add(pickup);
const mlrsLauncher=makeMLRS();mlrsLauncher.position.set(-103,0,-205);mlrsLauncher.rotation.y=Math.PI;world.add(mlrsLauncher);
const sandbags = new THREE.Group();
world.add(sandbags);
const defenses = [];
for (let i=0; i<8; i++) {
  if (i===4 || i===5) continue;
  const angle = i*TAU/8;
  defenses.push({x:Math.sin(angle)*4.5,z:26+Math.cos(angle)*4.5,height:.83,yaw:angle});
}
addArtInstances(sandbags,'sandbag',defenses,!touch);
const enemyBase=new THREE.Group();world.add(enemyBase);const objectives=[];
for(let i=0;i<20;i++){const x=(i%5-2)*29,z=-345-Math.floor(i/5)*32;const root=new THREE.Group();root.position.set(x,0,z);enemyBase.add(root);let name;
 if(i%5===4){name='ПУСКОВАЯ РСЗО';const vehicle=makeMLRS();vehicle.scale.setScalar(1.25);root.add(vehicle);}
 else if(i%3===0){name='РЛС';root.add(artModel('radar',{width:7,height:6,depth:6}));}
 else if(i%3===1){name='ТОПЛИВНЫЙ УЗЕЛ';tank(root,0,0,4.5,6);
   const reserveTank=artModel('fuel',{width:6.4});
   reserveTank.position.set(0,0,-5.3);
   root.add(reserveTank);
 }
 else{name='СКЛАД';warehouse(root,10,13);}
 const a={id:i,type:'objective',fuelNode:i%5!==4&&i%3===1,name,root,model:root,hp:100,maxHp:100,radius:7,destroyed:false,origin:V(x,3,z),fireTimer:0};objectives.push(a);
}
fence(enemyBase,0,-396,164,157);
const routeSectors = [12650, 10200, 7650, 5050, 2540, 840].map((distance, index) => ({
  number: index + 1, z: -385 + distance
}));
const approachWorld = new THREE.Group();
const routeScenery = new THREE.Group();
approachWorld.add(routeScenery);
approachWorld.visible = false;
scene.add(approachWorld);

const routeCities = [
  {name:'Ветрогорск', centerZ:CITY_CENTERS[0], style:'industry'},
  {name:'Ясноречье', centerZ:CITY_CENTERS[1], style:'river'},
  {name:'Боровые Высоты', centerZ:CITY_CENTERS[2], style:'park'}
].map((city, index) => ({...city, id:index, width:1000, length:2000,
  minZ:city.centerZ-1000, maxZ:city.centerZ+1000, group:new THREE.Group(), buildings:[], pads:[]}));
const routeVillages = [
  {name:'Луговая', z:14355}, {name:'Еловка', z:11070},
  {name:'Перелески', z:5660}, {name:'Дальние Поля', z:1360}
];
const settlementCover = [...routeCities];
function routeCityAt(z, padding = 0) {
  return routeCities.find(city => z >= city.minZ-padding && z <= city.maxZ+padding);
}
const cityTints = [0xc9d6da,0xddd6c1,0xcdc3b4].map(color=>new THREE.Color(color));
function addTower(city, x, z, width, depth, height, style, landmark = false) {
  const name = landmark ? (style===0?'tower3':'tower') : height<36?'walkup':style===1?'block':'slab';
  const yaw = Math.abs(z)%4 < 2 ? 0 : Math.PI;
  const placement = {x,z,width,height,depth,yaw,tint:cityTints[style]};
  if (!city.towers.has(name)) city.towers.set(name,[]);
  city.towers.get(name).push(placement);
  city.buildings.push(new THREE.Box3(V(x-width*.5-.5,0,z-depth*.5-.5),V(x+width*.5+.5,height,z+depth*.5+.5)));
  if (landmark) {
    beam(city.group,V(x,height-.1,z),V(x,height+5,z),.12,MAT.steel);
    ball(city.group,.25,x,height+5,z,redLampMat);
  }
}
function makeHelipad(city, side, z) {
  const x = side*70;
  mesh(new THREE.CylinderGeometry(10,10,.45,32),[MAT.concrete,helipadMat,MAT.concrete],city.group,x,.1,z);
  city.pads.push(V(x,4,z));
}
function makeRouteCity(city) {
  const parent = city.group;
  parent.name = city.name;
  approachWorld.add(parent);
  paintTerrain('paving',0,city.centerZ,city.width,city.length);
  paintTerrain('road',0,city.centerZ,35,city.length);
  for (const x of [-340,-182,182,340]) paintTerrain('road',x,city.centerZ,13,city.length);
  const parkTrees = [];
  city.towers = new Map();
  for (let row=0; row<11; row++) {
    const relativeZ = -830+row*166;
    const z = city.centerZ+relativeZ;
    if (city.style==='river' && Math.abs(relativeZ)<123) continue;
    paintTerrain('road',0,z-76,city.width,15);
    for (const side of [-1,1]) {
      for (let column=0; column<3; column++) {
        const index = row*7+column*3+(side===1?2:0)+city.id*5;
        const x = side*([119,250,405][column]+Math.sin(index*1.93)*9);
        if (city.style==='river' && column===0 && (side===-1&&row===6 || side===1&&row===4)) continue;
        if (city.style==='park' && column===2 && side===1 && row===5) continue;
        if (city.style==='park' && (row+column+side+12)%4===0) {
          paintTerrain('grass',x,z,55,62);
          for (const [dx,dz] of [[-12,-11],[9,12],[10,-17],[-10,14]]) {
            parkTrees.push({x:x+dx,z:z+dz,height:9+(index+dx+20)%5,yaw:index*.9});
          }
          continue;
        }
        const width = 28+index%5*5;
        const depth = 30+(index*3)%7*4;
        const tall = column===0 && (row+city.id)%3===0;
        const height = tall ? 113+index%5*8 : index%4===1?17+index%4:31+(index*13)%32;
        const style = city.style==='industry' ? (index%3===0?2:1) : city.style==='river' ? index%2 : (index+1)%3;
        addTower(city,x,z,width,depth,height,style,tall);
      }
    }
  }
  if (city.style==='industry') {
    for (const x of [-462,455]) {
      const z=city.centerZ+110;
      cyl(parent,14,15,32,x,16,z,MAT.wall,28);
      cyl(parent,15.3,15.3,1.2,x,32.6,z,MAT.dark,28);
      cyl(parent,2.8,3.5,75,x,37.5,z-40,MAT.steel,20);
      for (const y of [24,48,71]) cyl(parent,3.3,3.3,1.45,x,y,z-40,MAT.rust,20);
    }
  } else if (city.style==='river') {
    paintTerrain('water',0,city.centerZ,LAND.width,135);
    block(parent,39,.62,156,0,.22,city.centerZ,roadMat,.12);
    for (const x of [-19,19]) {
      beam(parent,V(x,.75,city.centerZ-75),V(x,.75,city.centerZ+75),.22,MAT.steel);
      for (let z=-70;z<=70;z+=14) cyl(parent,.17,.2,1.05,x,.61,city.centerZ+z,MAT.steel,8);
    }
    addTower(city,-106,city.centerZ+164,31,33,143,0,true);
    addTower(city,106,city.centerZ-164,31,33,131,0,true);
  } else {
    for (const x of [-82,82]) paintTerrain('grass',x,city.centerZ,37,238);
    cyl(parent,20,23,9,420,4.5,city.centerZ,MAT.wall,36);
    ball(parent,20,420,8.5,city.centerZ,MAT.olive,1,.29,1);
  }
  makeHelipad(city,-1,city.maxZ-210);
  makeHelipad(city,1,city.maxZ-310);
  addTreeGrove(parent,'deciduous',parkTrees);
  for (const [name, buildings] of city.towers) addArtInstances(parent,name,buildings,!touch);
  batchStatic(parent);
}
function makeVillage(village) {
  const group = new THREE.Group();
  group.name = village.name;
  approachWorld.add(group);
  const cover = {minZ:village.z-95,maxZ:village.z+95,buildings:[]};
  settlementCover.push(cover);
  paintTerrain('road',0,village.z,242,9);
  const houses = [];
  for (const side of [-1,1]) {
    for (let i=0;i<8;i++) {
      const x = side*(39+i%4*24);
      const z = village.z+(i<4?-28:32)+Math.sin(i*2.1)*7;
      const width = 9+i%3*1.8;
      const depth = 11+i%2*2.6;
      const height = 7.5+i%3*.4;
      houses.push({x,z,width,depth,height,yaw:i<4?0:Math.PI,tint:cityTints[(i+side+3)%3]});
      cover.buildings.push(new THREE.Box3(V(x-width*.5,0,z-depth*.5),V(x+width*.5,height,z+depth*.5)));
    }
  }
  cyl(group,4.2,4.8,10,142,5,village.z-14,MAT.steel,21);
  ball(group,4.3,142,10,village.z-14,MAT.wall,1,.42,1);
  addArtInstances(group,'village-house',houses.filter((_,i)=>i%4!==0),!touch);
  addArtInstances(group,'house',houses.filter((_,i)=>i%4===0),!touch);
  batchStatic(group);
}
function makeApproachScenery() {
  createRouteTerrain(routeScenery);
  paintTerrain('road',0,7890,11,14600);
  for (let i=0; i<76; i++) {
    const z=820+Math.floor(i/2)*386;
    if (routeCityAt(z,190)) continue;
    const side=i%2===0?-1:1;
    paintTerrain(i%3===0?'soil':'field',side*(116+i%6*19),z,94+i%5*28,256+i%4*47,Math.sin(i*2.4)*.09);
  }
  const forestCenters = [14520,11430,10520,9690,6720,6080,4960,1940,1060,720];
  for (const [cluster, center] of forestCenters.entries()) {
    const pine = [], deciduous = [];
    for (let i=0; i<90; i++) {
      const n = cluster*90+i;
      const z = center + Math.sin(n*4.134)*206;
      if (routeCityAt(z,18)) continue;
      const x = (cluster%2===0?-1:1)*(298+Math.sin(n*2.371)*217) + Math.sin(n*8.8)*20;
      (i%5===0?deciduous:pine).push({x,z,height:7+i%13*.83,yaw:n*2.39996});
    }
    addTreeGrove(approachWorld,'pine',pine);
    addTreeGrove(approachWorld,'deciduous',deciduous);
  }
  for(const city of routeCities) makeRouteCity(city);
  for(const village of routeVillages) makeVillage(village);
}
makeApproachScenery();
// Gardens border the service district; the playable pads and road entrances stay accessible.
const yardHomes=[
  [-142,-320,0],[-143,-376,.1],[-142,-448,.13],[142,-326,3.16],[143,-429,3.12],
  [-76,-534,.05],[-34,-537,.08],[23,-541,-.12],[67,-532,-.09]
];
const yards=yardHomes.map(([x,z,yaw],i)=>({x,z,y:terrainHeight(x,z),yaw,width:9.2+i%3*.9}));
addArtInstances(world,'village-house',yards,true);
const estate=[{x:-154,z:-410,y:terrainHeight(-154,-410),yaw:1.58,width:28},
  {x:142,z:-374,y:terrainHeight(142,-374),yaw:-1.58,width:26}];
addArtInstances(world,'walkup',estate,true);
function dressVerge(parent,positions){
  const place=(list)=>list.map(([x,z,height,yaw])=>({x,z,y:terrainHeight(x,z),height,yaw}));
  addArtInstances(parent,'granite-verge',place(positions.rock),!touch);
  addArtInstances(parent,'hedge',place(positions.shrub),!touch);
}
dressVerge(world,{rock:[[-11,11,.83,.32],[16,3,.67,1.32],[-110,-281,.53,.4],[88,-486,.95,2.4],[-119,-410,.8,.65]],
  shrub:[[-13,13,1.10,-.24],[18,-4,1.28,.8],[24,-76,1.45,.43],[-123,-296,1.13,1.5],[-120,-446,1.42,.86],[119,-400,1.4,-.8],[-68,-512,1.31,2.1]]});
for(const village of routeVillages){
  const z=village.z;
  dressVerge(approachWorld,{rock:[[-29,z+42,1.17,1],[72,z-62,.90,2.4]],
    shrub:[[29,z+37,1.65,.3],[-51,z-58,1.4,2.5],[-85,z+53,1.74,1.3]]});
}

const defenders=[];
function makeDefense(kind,x,z,unlockRound,options={}) {
  const root = makeTurret(kind === 'sam');
  root.position.set(x, 0, z);
  if (kind === 'sam') root.scale.setScalar(1.18);
  (options.route ? approachWorld : enemyBase).add(root);
  if (options.route) paintTerrain('paving',x,z,15,15);
  const hp = kind === 'sam' ? 140 : 100;
  const range = options.route ? (kind === 'sam' ? 565 : 290) : (kind === 'sam' ? 165 : 125);
  const name = kind === 'sam' ? (options.route ? 'ЗРК НА МАРШРУТЕ' : 'ЗРК БАЗЫ') : 'ЗЕНИТНАЯ УСТАНОВКА';
  const defense = {id:defenders.length,type:'defense',kind,name,root,model:root,
    origin:V(x,kind==='sam'?3.4:2.1,z),baseScale:root.scale.clone(),baseHp:hp,hp,maxHp:hp,
    radius:5,destroyed:false,fireTimer:0,unlockRound,range,active:false,lock:0,cooldown:2,
    rounds:24,reload:0,burst:0,pause:0,ammo:2,scan:0,hasSight:false,...options};
  defenders.push(defense);
  return defense;
}
for(let row=0;row<4;row++)for(const side of [-1,1])makeDefense('gun',side*94,-343-row*34,1+row*2,{easyHidden:side===1});
makeDefense('sam',-106,-448,3);makeDefense('sam',106,-453,5,{easyHidden:true});makeDefense('sam',0,-491,7,{easyHidden:true});
makeDefense('gun',-45,-323,1,{hardOnly:true});
makeDefense('gun',45,-402,3,{hardOnly:true});
makeDefense('gun',-46,-468,5,{hardOnly:true});
makeDefense('sam',1,-468,4,{hardOnly:true});
for (const sector of routeSectors) {
  const side = sector.number % 2 === 0 ? 1 : -1;
  makeDefense('gun', side * 73, sector.z, 1, {route:true});
  if (sector.number % 2 === 0) makeDefense('sam', -side * 59, sector.z + 85, 1, {route:true,easyHidden:sector.number!==6});
  makeDefense(sector.number % 2 === 0 ? 'gun' : 'sam', -side * 96, sector.z - 72, 1, {route:true,hardOnly:true});
}
for (const city of routeCities) {
  makeDefense('gun',65,city.maxZ-115,1,{route:true,city,range:258});
  makeDefense('gun',-65,city.minZ+177,1,{route:true,city,range:258,easyHidden:true});
  makeDefense('sam',63,city.centerZ+214,1,{route:true,city,range:422,hardOnly:true});
}
makeDefense('gun',91,14035,1,{route:true,range:274,easyHidden:true});
makeDefense('gun',-83,10820,1,{route:true,range:274});
makeDefense('gun',89,6110,1,{route:true,range:274});
makeDefense('sam',-79,1730,1,{route:true,range:455,easyHidden:true});
makeDefense('gun',-86,11730,1,{route:true,range:303,hardOnly:true});
makeDefense('gun',84,5420,1,{route:true,range:303,hardOnly:true});
const searchlights=[];let searchOn=true;
for(const x of [-18,18]){const root=new THREE.Group();root.position.set(x,0,15);world.add(root);cyl(root,.4,.7,2,0,1,0,MAT.olive);const pivot=new THREE.Group();pivot.position.y=2.4;root.add(pivot);ball(pivot,.65,0,0,0,MAT.olive);const face=cyl(pivot,.5,.6,.18,0,0,-.6,lampMat);face.rotation.x=Math.PI/2;const light=new THREE.SpotLight(0xf8eac6,180,190,.15,.75,1.5);light.position.set(0,0,-.5);pivot.add(light);const target=new THREE.Object3D();target.position.set(0,45,-85);root.add(target);light.target=target;
 const cone=mesh(new THREE.ConeGeometry(11,95,24,1,true),new THREE.MeshBasicMaterial({color:0xe3e5b9,transparent:true,opacity:.04,side:THREE.DoubleSide,depthWrite:false,blending:THREE.AdditiveBlending}),root,0,0,0);cone.castShadow=false;searchlights.push({root,pivot,light,target,cone});}
let operatorDeck=null;
const weaponRig=new THREE.Group();camera.add(weaponRig);weaponRig.position.set(0,-.63,-.65);
function fitOperatorDeck(){
  if(!operatorDeck)return;
  const compact=clamp((.92-innerWidth/Math.max(1,innerHeight))/.46,0,1);
  operatorDeck.userData.slots.port.position.x=.4*compact;
  operatorDeck.userData.slots.starboard.position.x=-.3*compact;
}
function setWeaponModel() {
  operatorDeck=null;
  for (const child of [...weaponRig.children]) {
    if (child.isLight) continue;
    weaponRig.remove(child);
    child.traverse(disposeModelPart);
  }
  if (S.role==='fpv'||isStrike()) return;
  const name = S.role==='mog' ? 'pickup' : 'aa';
  if(S.role==='aa'){
    operatorDeck=artModel('operator-deck');
    operatorDeck.traverse(p=>{if(p.isMesh){p.castShadow=false;p.receiveShadow=false;}});
    weaponRig.add(operatorDeck);fitOperatorDeck();
  }
  const asset = artAsset(name);
  const node = asset.nodes.find(part=>part.slot==='pitch');
  const scale = asset.unit*(S.role==='mog'?.66:.74);
  for (const part of node.parts) {
    const barrel = mesh(part.geometry.clone(),part.material,weaponRig,0,touch?-.2:-.02,0);
    barrel.scale.setScalar(scale);
    barrel.castShadow = false;
  }
}
const muzzleLight=new THREE.PointLight(0xffc584,0,14,2);muzzleLight.position.set(0,-.35,-2);camera.add(muzzleLight);
const flashLights=[];
for(let i=0;i<6;i++){
  const l=new THREE.PointLight(0xffb066,0,95,2);
  const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture,color:0xffa353,
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
  glow.visible=false;
  glow.renderOrder=3;
  scene.add(l,glow);
  flashLights.push({l,glow,glowSize:0,life:0,duration:1,power:0});
}
const rings = [];
const ringGeo = new THREE.RingGeometry(.36,1,80,2);
for (let i=0;i<10;i++) {
  const material = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.DoubleSide, forceSinglePass:true,
    uniforms:{hue:{value:new THREE.Color()},strength:{value:0},seed:{value:0},age:{value:0}},
    vertexShader:`
      varying vec2 vLocal;
      void main(){
        vLocal=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 vLocal;
      uniform vec3 hue;
      uniform float strength,seed,age;
      void main(){
        float angle=atan(vLocal.y,vLocal.x)+seed;
        float scallop=.018*sin(7.*angle+age)+.013*sin(13.*angle-1.7*age)+.007*cos(23.*angle);
        float radius=length(vLocal)+scallop;
        float front=smoothstep(.77,.885,radius)*(1.-smoothstep(.885,.945,radius));
        float wake=.27*smoothstep(.48,.74,radius)*(1.-smoothstep(.74,.845,radius));
        float patches=.68+.18*cos(5.*angle+.8*age)+.14*sin(9.*angle);
        float alpha=(front+wake)*patches*strength;
        if(alpha<.007)discard;
        gl_FragColor=vec4(hue,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mark = new THREE.Mesh(ringGeo,material);
  mark.visible = false;
  mark.renderOrder = 1;
  scene.add(mark);
  rings.push({m:mark,life:0,duration:1,power:1,grounded:false});
}

const PARTICLE_COUNT=touch?1700:2800;
const particles = {
  cursor:0, pos:new Float32Array(PARTICLE_COUNT*3), vel:new Float32Array(PARTICLE_COUNT*3),
  col:new Float32Array(PARTICLE_COUNT*3), size:new Float32Array(PARTICLE_COUNT),
  life:new Float32Array(PARTICLE_COUNT), max:new Float32Array(PARTICLE_COUNT),
  type:new Float32Array(PARTICLE_COUNT), opacity:new Float32Array(PARTICLE_COUNT),
  floor:new Float32Array(PARTICLE_COUNT)
};
// Each active sprite is one instance in a single, depth-sorted transparent draw.
// A billboard can fill a chase-camera shot on phones with very small GL point limits.
const fxAtlas=artTexture('billow-atlas',true);
fxAtlas.wrapS=fxAtlas.wrapT=THREE.ClampToEdgeWrapping;
fxAtlas.anisotropy=1;
const pGeo=new THREE.InstancedBufferGeometry();
pGeo.setAttribute('position',new THREE.Float32BufferAttribute([-.5,-.5,0,.5,-.5,0,.5,.5,0,-.5,.5,0],3));
pGeo.setIndex([0,1,2,0,2,3]);
const spriteStride=14;
const spriteBuffer=new THREE.InstancedInterleavedBuffer(new Float32Array(PARTICLE_COUNT*spriteStride),spriteStride);
spriteBuffer.setUsage(THREE.DynamicDrawUsage);
for(const [name,components,offset] of [['centerAge',4,0],['tintAlpha',4,4],['velocitySeed',4,8],['sizeType',2,12]]) {
  pGeo.setAttribute(name,new THREE.InterleavedBufferAttribute(spriteBuffer,components,offset));
}
pGeo.instanceCount=0;
const pMat=new THREE.ShaderMaterial({
  transparent:true,depthWrite:false,fog:true,
  uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),atlas:{value:fxAtlas},
    ready:{value:0},skyLight:{value:1},screenH:{value:innerHeight}},
  vertexShader:`
    #include <fog_pars_vertex>
    attribute vec4 centerAge,tintAlpha,velocitySeed;
    attribute vec2 sizeType;
    uniform float screenH;
    varying vec2 vUv;
    varying vec4 vTint,vSprite;
    void main(){
      float age=centerAge.w, seed=velocitySeed.w, type=sizeType.y;
      vec4 mvPosition=viewMatrix*vec4(centerAge.xyz,1.);
      float depth=max(-mvPosition.z,.001);
      float pixel=2.*depth/(projectionMatrix[1][1]*screenH);
      float diameter=min(sizeType.x,depth*.82);
      vec2 corner=position.xy;
      vUv=corner+.5;
      vTint=tintAlpha;
      vSprite=vec4(type,age,seed,0.);
      if(type<.5||type>4.5){
        vec2 across=(mat3(viewMatrix)*velocitySeed.xyz).xy;
        float speed=length(across);
        vec2 dir=speed<.001?vec2(0.,1.):across/max(.001,speed);
        vec2 side=vec2(-dir.y,dir.x);
        float len=type<.5?max(diameter*1.3+speed*.035,pixel*2.):max(diameter,pixel*1.4);
        float width=max(diameter*(type<.5?.25:.57),pixel*.83);
        mvPosition.xy+=dir*(corner.y*len)+side*(corner.x*width);
      }else{
        bool dust=type>1.5&&type<2.5;
        bool fire=type>2.5&&type<3.5;
        float angle=(seed-.5)*(fire?.67:1.24)+(seed-.5)*age*(dust?.24:.68);
        vec2 scale=dust?vec2(1.53,.63):fire?vec2(.91,1.14):vec2(1.08,.99);
        vec2 offset=corner*scale*diameter;
        float c=cos(angle),s=sin(angle);
        mvPosition.xy+=vec2(c*offset.x-s*offset.y,s*offset.x+c*offset.y);
        if(dust)mvPosition.y+=.19*diameter;
        vTint.a*=smoothstep(.15,.95,depth/max(sizeType.x,.001));
      }
      gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader:`
    #include <fog_pars_fragment>
    varying vec2 vUv;
    varying vec4 vTint,vSprite;
    uniform sampler2D atlas;
    uniform float ready,skyLight;
    vec4 billow(vec2 uv,float row,float col){
      vec2 gutter=clamp(uv,.013,.987);
      return texture2D(atlas,(gutter+vec2(col,3.-row))*.25);
    }
    void main(){
      float type=vSprite.x,age=vSprite.y,seed=vSprite.z;
      vec2 q=vUv-.5;
      float alpha=vTint.a;
      vec3 radiance=vTint.rgb;
      if(type<.5){
        float body=1.-smoothstep(.13,.5,abs(q.x));
        alpha*=body*(1.-smoothstep(.20,.5,abs(q.y)))*(.51+.49*vUv.y);
        radiance=mix(vTint.rgb*2.5,vec3(6.0,3.0,1.1),max(0.,.52-age)*body);
      }else if(type>4.5){
        float width=mix(.20,.46,smoothstep(.06,.65,vUv.y));
        alpha*=1.-smoothstep(width-.09,width,abs(q.x+q.y*(seed-.5)));
        alpha*=smoothstep(.03,.19,vUv.y)*(1.-smoothstep(.74,.97,vUv.y));
        radiance*=skyLight*(.61+.56*step(q.x,.08));
      }else{
        bool fire=type>2.5&&type<3.5;
        float row=type<1.5?0.:type<2.5?2.:fire?1.:3.;
        vec2 uv=vec2(seed>.5?1.-vUv.x:vUv.x,vUv.y);
        float frame=clamp((fire?age*1.16:age)*2.74+seed*.25,0.,3.);
        vec4 texel;
        if(ready>.5){
          float cell=floor(frame);
          texel=mix(billow(uv,row,cell),billow(uv,row,min(cell+1.,3.)),fract(frame));
        }else{
          float edge=length(q)*(2.05+.19*sin(13.*q.y)*cos(9.*q.x));
          texel=vec4(fire?vec3(1.,.34,.05):vec3(.32),1.-smoothstep(.38,.99,edge));
        }
        alpha*=texel.a;
        radiance*=texel.rgb*(fire?mix(3.65,1.1,age):skyLight);
      }
      if(alpha<.009)discard;
      gl_FragColor=vec4(radiance,alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`
});
const pBatch=new THREE.Mesh(pGeo,pMat);
pBatch.name='Огонь, дым, пыль и осколки';
pBatch.frustumCulled=false;
pBatch.renderOrder=2;
pBatch.visible=false;
scene.add(pBatch);
const spriteOrder=[], spriteDepth=new Float32Array(PARTICLE_COUNT);
const viewDirection=V();
const spriteSeed=Float32Array.from({length:PARTICLE_COUNT},(_,i)=>((Math.imul(i+1,2654435761)>>>0)/4294967296));

function stageParticles(){
  const forward=camera.getWorldDirection(viewDirection);
  const view=camera.matrixWorldInverse.elements,verticalSlope=1/camera.projectionMatrix.elements[5];
  const horizontalSlope=verticalSlope*camera.aspect;
  spriteOrder.length=0;
  const count=Math.min(PARTICLE_COUNT,particles.cursor);
  for(let i=0;i<count;i++){
    if(particles.life[i]<=0||particles.opacity[i]<.009)continue;
    const k=i*3;
    const dx=particles.pos[k]-camera.position.x,dy=particles.pos[k+1]-camera.position.y,dz=particles.pos[k+2]-camera.position.z;
    const depth=dx*forward.x+dy*forward.y+dz*forward.z;
    const margin=particles.size[i]*1.7+1;
    if(depth<=camera.near||depth>camera.far+margin)continue;
    if(Math.abs(view[0]*dx+view[4]*dy+view[8]*dz)>horizontalSlope*depth+margin||
       Math.abs(view[1]*dx+view[5]*dy+view[9]*dz)>verticalSlope*depth+margin)continue;
    spriteDepth[i]=depth;
    spriteOrder.push(i);
  }
  spriteOrder.sort((a,b)=>spriteDepth[b]-spriteDepth[a]);
  const buffer=spriteBuffer.array;
  for(let n=0;n<spriteOrder.length;n++){
    const i=spriteOrder[n], k=i*3, offset=n*spriteStride;
    for(let axis=0;axis<3;axis++){
      buffer[offset+axis]=particles.pos[k+axis];
      buffer[offset+4+axis]=particles.col[k+axis];
      buffer[offset+8+axis]=particles.vel[k+axis];
    }
    buffer[offset+3]=clamp(1-particles.life[i]/particles.max[i],0,1);
    buffer[offset+7]=particles.opacity[i];
    buffer[offset+11]=spriteSeed[i];
    buffer[offset+12]=particles.size[i];
    buffer[offset+13]=particles.type[i];
  }
  pGeo.instanceCount=spriteOrder.length;
  pBatch.visible=pGeo.instanceCount>0;
  if(pGeo.instanceCount){
    spriteBuffer.clearUpdateRanges();
    spriteBuffer.addUpdateRange(0,pGeo.instanceCount*spriteStride);
    spriteBuffer.needsUpdate=true;
  }
  pMat.uniforms.ready.value=fxAtlas.image?.width>4?1:0;
  pMat.uniforms.skyLight.value=env.time==='night'?.34:env.time==='dusk'?.78:1.07;
}

function writeParticle(type,x,y,z,vx,vy,vz,size,duration,r,g,b){
  const i=particles.cursor++%PARTICLE_COUNT,k=i*3;
  particles.pos[k]=x; particles.pos[k+1]=y; particles.pos[k+2]=z;
  particles.vel[k]=vx; particles.vel[k+1]=vy; particles.vel[k+2]=vz;
  particles.col[k]=r; particles.col[k+1]=g; particles.col[k+2]=b;
  particles.size[i]=size;
  particles.life[i]=particles.max[i]=duration;
  particles.type[i]=type;
  particles.opacity[i]=0;
  if(type===0||type===5)particles.floor[i]=(isStrike()?strikeFloor(x,z):terrainHeight(x,z))+.06;
}

function emit(p,count,type=0,scale=1){
  for(let j=0;j<count;j++){
    const x=p.x+rnd(-.42,.42)*scale,y=p.y+rnd(-.36,.45)*scale,z=p.z+rnd(-.42,.42)*scale;
    if(type===1){
      const shade=rnd(.69,1.04);
      writeParticle(type,x,y,z,rnd(-1,1),rnd(1,2.65)*scale,rnd(-1,1),
        rnd(2.7,5.6)*scale,rnd(2,4.8),shade,shade*1.015,shade);
    }else{
      const azimuth=rnd(0,TAU),lift=rnd(-.35,1),speed=rnd(2.2,15)*scale;
      const lateral=Math.sqrt(1-lift*lift)*speed;
      writeParticle(type,x,y,z,Math.cos(azimuth)*lateral,lift*speed,Math.sin(azimuth)*lateral,
        rnd(.13,.52)*scale,rnd(.24,1.22),rnd(1.4,2.7),rnd(.46,1.08),rnd(.075,.23));
    }
  }
}

function emitDustFront(point,count,size){
  for(let n=0;n<count;n++){
    const angle=rnd(0,TAU),speed=rnd(4.5,13)*size,offset=rnd(.35,2.45)*size;
    const dx=Math.cos(angle),dz=Math.sin(angle),shade=rnd(.78,1.13);
    writeParticle(2,point.x+dx*offset,point.y+rnd(.08,.55)*size,point.z+dz*offset,
      dx*speed,rnd(.62,1.9)*size,dz*speed,rnd(1.8,3.9)*size,rnd(1.1,2.65),shade,shade,shade);
  }
}

function burstSprites(p,power,grounded){
  emit(p,Math.round((touch?23:37)*power),0,power*1.30);
  const clouds=Math.ceil((touch?4:7)*Math.sqrt(power));
  for(let j=0;j<clouds;j++){
    const angle=(j+rnd(-.35,.35))/clouds*TAU,extent=rnd(.55,2.15)*power;
    const dx=Math.cos(angle),dz=Math.sin(angle);
    const x=p.x+dx*extent,y=p.y+rnd(grounded?.15:-.72,1.45)*power,z=p.z+dz*extent;
    const lift=grounded?rnd(2.8,6.1):rnd(-.6,3.4);
    writeParticle(3,x,y,z,dx*rnd(1,4.3)*power,lift*power,dz*rnd(1,4.3)*power,
      rnd(3.0,5.3)*power,rnd(.30,.88),1.08,rnd(.86,1.13),rnd(.77,1.03));
    writeParticle(grounded?4:1,x,y+.35*power,z,dx*rnd(.5,2.8),rnd(1.7,3.9)*power,
      dz*rnd(.5,2.8),rnd(3.1,5.2)*power,rnd(2.0,4.2),.83,.87,.89);
  }
  const chips=Math.ceil((touch?5:9)*power);
  for(let j=0;j<chips;j++){
    const speed=rnd(6,17)*power,az=rnd(0,TAU),shade=rnd(.095,.23);
    writeParticle(5,p.x,p.y+.18,p.z,Math.cos(az)*speed,rnd(grounded?3:-5,14)*power,Math.sin(az)*speed,
      rnd(.18,.52)*power,rnd(.58,1.85),shade,shade*.86,shade*.73);
  }
}

function blastRing(point,power,duration=.55,color=0xffc896,grounded=false){
  const ring=rings.find(r=>r.life<=0)||rings.reduce((a,b)=>a.life<b.life?a:b);
  ring.m.position.copy(point);
  if(grounded)ring.m.rotation.set(-Math.PI/2,0,0);
  else ring.m.quaternion.copy(camera.quaternion);
  const uniforms=ring.m.material.uniforms;
  uniforms.hue.value.setHex(color);
  uniforms.seed.value=rnd(0,TAU);
  uniforms.age.value=0;
  uniforms.strength.value=0;
  ring.m.visible=true;ring.life=ring.duration=duration;ring.power=power;ring.grounded=grounded;
}

function explosion(p,power=1,quiet=false,groundOverride=null){
  const groundY=isStrike()?strikeFloor(p.x,p.z):terrainHeight(p.x,p.z);
  const grounded=groundOverride??(p.y-groundY<3.0+power*1.45);
  burstSprites(p,power,grounded);
  pulseLight(p,2500*power,.29,4.7*power);
  if(grounded){
    const surface=V(p.x,groundY+.18,p.z);
    emitDustFront(surface,Math.ceil((touch?9:15)*Math.sqrt(power)),power*.94);
    blastRing(surface,power,clamp(.49+power*.10,.51,.84),0xe9c59e,true);
  }else blastRing(p,power,.45,0xffe4c0);
  const d=p.distanceTo(camera.position);
  S.shake=Math.max(S.shake,clamp(power*18/Math.max(d,12),.015,.55));
  if(!quiet)AudioFX.boom(clamp(65/Math.max(d,15),.08,1));
}
const decorative=[];for(let i=0;i<3;i++){const d=makeDrone('loiter');d.scale.setScalar(1.7);d.position.set(-35+i*37,65+i*6,-185-i*40);scene.add(d);decorative.push(d);}
const AudioFX={ctx:null,enabled:true,master:null,noise:null,engine:null,engineGain:null,
 init(){if(this.ctx){this.ctx.resume().catch(()=>{});return;}try{const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return;this.ctx=new AC();this.master=this.ctx.createGain();this.master.gain.value=this.enabled?.25:0;this.master.connect(this.ctx.destination);this.noise=this.ctx.createBuffer(1,this.ctx.sampleRate*2,this.ctx.sampleRate);const d=this.noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1;
 this.engine=this.ctx.createOscillator();this.engine.type='sawtooth';this.engine.frequency.value=65;this.engineGain=this.ctx.createGain();this.engineGain.gain.value=0;const f=this.ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=220;this.engine.connect(f);f.connect(this.engineGain);this.engineGain.connect(this.master);this.engine.start();}catch(e){console.warn('Audio unavailable',e);}},
 burst(duration,volume,frequency,kind='noise',pan=0){
  if(!this.ctx||!this.enabled)return;
  const ctx=this.ctx,t=ctx.currentTime,gain=ctx.createGain(),filter=ctx.createBiquadFilter();
  filter.type='lowpass';filter.frequency.setValueAtTime(frequency,t);filter.frequency.exponentialRampToValueAtTime(60,t+duration);
  const source=kind==='noise'?ctx.createBufferSource():ctx.createOscillator();
  if(kind==='noise')source.buffer=this.noise;
  else {source.type='triangle';source.frequency.setValueAtTime(frequency,t);source.frequency.exponentialRampToValueAtTime(45,t+duration);}
  gain.gain.setValueAtTime(volume,t);gain.gain.exponentialRampToValueAtTime(.001,t+duration);
  const stereo=pan&&ctx.createStereoPanner?ctx.createStereoPanner():null;
  source.connect(filter);filter.connect(gain);
  if(stereo){stereo.pan.value=pan;gain.connect(stereo);stereo.connect(this.master);}
  else gain.connect(this.master);
  source.start();source.stop(t+duration);
  source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();stereo?.disconnect();};
 },
 shot(){this.burst(.095,.7,2300);this.burst(.11,.3,135,'tone');},boom(v=1){this.burst(1,.85*v,680);this.burst(.65,.7*v,95,'tone');},hit(){this.burst(.06,.26,1800,'tone');},reload(){this.burst(.13,.3,900);},confirm(){this.burst(.16,.2,580,'tone');},
 update(dt){if(!this.ctx)return;const active=S.phase==='playing'||S.phase==='launching',engine=active&&(S.role==='fpv'||S.role==='mog')&&!(isPlane()&&flight.impacted);this.engineGain.gain.setTargetAtTime(engine?.035:0,this.ctx.currentTime,.2);this.engine.frequency.setTargetAtTime(isPlane()?65+S.velocity.length()*.78:S.role==='fpv'?135:45+S.velocity.length()*3,this.ctx.currentTime,.12);},
 toggle(){this.enabled=!this.enabled;if(this.master)this.master.gain.setTargetAtTime(this.enabled?.25:0,this.ctx.currentTime,.05);document.querySelectorAll('.sound-button').forEach(b=>{b.style.opacity=this.enabled?'1':'.45';b.setAttribute('aria-label',this.enabled?'Выключить звук':'Включить звук');b.title=this.enabled?'Выключить звук':'Включить звук';});safeStore('rubezhSound',this.enabled?'1':'0');}
};
function safeStore(key,value){try{localStorage.setItem(key,value);}catch(e){}}
function safeRead(key){try{return localStorage.getItem(key);}catch(e){return null;}}
function normalizeDroneSettings(value = {}) {
  return {
    type: value?.type === 'plane' ? 'plane' : 'quad',
    difficulty: Object.hasOwn(DRONE_DIFFICULTIES, value?.difficulty) ? value.difficulty : 'normal',
    view: value?.view === 'third' ? 'third' : 'first'
  };
}
let droneSettings = normalizeDroneSettings();
try { droneSettings = normalizeDroneSettings(JSON.parse(safeRead('rubezhDroneSettings'))); } catch (e) {}
const S={phase:'menu',role:'aa',round:1,kills:0,money:600,playerHp:100,maxPlayerHp:100,ammo:48,maxAmmo:48,reload:0,reloadTime:3.2,shotCd:0,missileCd:0,missiles:2,droneReserve:3,damage:35,fireInterval:.115,upgrades:{power:0,service:0,armor:0,radar:0,evolve:0,uav:0},yaw:0,pitch:.12,position:V(0,4.05,26),velocity:V(),shake:0,recoil:0,clock:0,waveClock:0,spawnTimer:1,spawned:0,plan:[],eventAt:0,eventType:'',eventDone:false,roundKills:0,roundEarned:0,combo:0,lastKill:-100,toastUntil:0,eventUntil:0,hitUntil:0,hudClock:0,ammoDirty:true,activeObjectives:[],bombCd:0,lastNearMiss:-100,ended:false,fpvDamageCd:0,roundEnding:0,zoom:false,supportStock:0,missileStock:0,supportSerial:0,salvoDone:true,salvoRemaining:0,salvoCd:0,salvoAt:8,shopTab:'upgrades',defenseSurgeUntil:0};
S.droneType = 'quad';
S.droneDifficulty = 'normal';
S.droneView = 'first';
const flight = {target:null, launchZ:0, checkpointZ:0, passed:0, warned:0,
  nearBase:false, impacted:false, pendingSupport:0, bank:0, lastYaw:0, previous:V(), cityVisits:new Set()};
const planeObjectives = objectives.filter(a => a.id % 2 === Math.floor(a.id / 2) % 2);
const chaseOffset = V();
let chaseReady = false;
const isPlane = () => S.role === 'fpv' && S.droneType === 'plane';
const isStrike = () => S.role === 'mlrs';
const droneDifficulty = () => DRONE_DIFFICULTIES[S.droneDifficulty];
const missionObjectives = () => isPlane() ? planeObjectives : objectives;
function defensePresent(d) {
  return S.role === 'fpv' && !opQuad() && (!d.route || isPlane()) &&
    (!d.hardOnly || S.droneDifficulty === 'hard') && (!d.easyHidden || S.droneDifficulty !== 'easy');
}
function applyDroneArmor() {
  const difficulty = S.role === 'fpv' ? droneDifficulty() : DRONE_DIFFICULTIES.normal;
  for (const a of objectives) a.maxHp = Math.round(100 * difficulty.objectiveArmor);
  for (const d of defenders) d.maxHp = Math.round(d.baseHp * difficulty.defenseArmor);
}
function formatDistance(distance) {
  return distance >= 1000 ? `${(distance / 1000).toFixed(1).replace('.', ',')} км` : `${Math.round(distance)} м`;
}
function planeSpeed(distance) {
  return lerp(PLANE_APPROACH_SPEED, PLANE_CRUISE_SPEED, THREE.MathUtils.smoothstep(distance, 165, 600));
}
function flightETA(distance, speedFactor = 1) {
  const approach = Math.min(distance, 600);
  let seconds = (distance - approach) / PLANE_CRUISE_SPEED;
  for (let i = 0; i < 12; i++) seconds += approach / 12 / planeSpeed(approach * (i + .5) / 12);
  return Math.ceil(seconds / speedFactor);
}
const input={fire:false,keys:new Set(),stick:{x:0,y:0},lift:0,throttle:0,aimId:null,aimLast:{x:0,y:0},stickId:null};
const enemies=[],bullets=[],guided=[],bombs=[],supports=[],hostileMissiles=[],routeHelicopters=[];const aimDirection=V(),tempV=V(),tmpP=V(),ray=new THREE.Ray();
const bulletGeo=new THREE.CylinderGeometry(.045,.045,1,5);bulletGeo.rotateX(Math.PI/2);const bulletMat=new THREE.MeshBasicMaterial({color:0xffe3a3});
for(let i=0;i<80;i++){const m=mesh(bulletGeo,bulletMat,scene);m.visible=false;m.castShadow=false;bullets.push({mesh:m,active:false,pos:V(),prev:V(),velocity:V(),life:0});}
const supportBulletMat=new THREE.MeshBasicMaterial({color:0xc6f6a6});
const helicopterTracerMat=new THREE.MeshBasicMaterial({color:0xffb960});
const bombGeo=new THREE.SphereGeometry(.15,10,6),bombMaterial=MAT.black;
const groundMark=mesh(new THREE.RingGeometry(2.6,2.85,48),new THREE.MeshBasicMaterial({color:0xefaa62,transparent:true,opacity:.75,depthWrite:false}),scene);groundMark.rotation.x=-Math.PI/2;groundMark.visible=false;groundMark.castShadow=false;
const markerContainer=document.createElement('div');markerContainer.id='objectiveMarkers';markerContainer.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:6;overflow:hidden';$('hud').appendChild(markerContainer);const objectiveMarkers=[];
for(let i=0;i<2;i++){const d=document.createElement('div');d.style.cssText='position:absolute;text-align:center;color:#ffc186;font:9px Courier New,monospace;text-shadow:0 2px 6px #000;transform:translate(-50%,-50%);min-width:100px';d.innerHTML='<span style="display:block;font-size:27px;line-height:1.4">◇</span><span></span>';markerContainer.appendChild(d);objectiveMarkers.push(d);}
const LAUNCH_BASE_Z = 14610;
const LAUNCH_IGNITION = .82;
const LAUNCH_DURATION = 4;
const launch = {
  active: false, elapsed: 0, viewTime: 0, exhaustIn: 0, path: null,
  truckPosition: V(), point: V(), tangent: V(), cameraOffset: V(), look: V()
};

function makeLaunchBase() {
  const base = new THREE.Group();
  base.name = 'Стартовая база';
  base.position.z = LAUNCH_BASE_Z;
  approachWorld.add(base);
  paintTerrain('paving',0,LAUNCH_BASE_Z,236,177);
  paintTerrain('road',0,LAUNCH_BASE_Z-115,13,65);
  paintTerrain('road',0,LAUNCH_BASE_Z+18,214,10);

  const shelter = artModel('warehouse',{width:34,height:11,depth:23});
  shelter.position.set(-93,0,35);
  shelter.rotation.y = Math.PI*.5;
  base.add(shelter);
  const crew = artModel('house',{width:12,height:6,depth:14});
  crew.position.set(97,0,46);
  base.add(crew);
  const fuel = artModel('fuel',{width:7});
  fuel.position.set(-88,0,11);
  base.add(fuel);
  const comms = artModel('radar',{depth:7});
  comms.position.set(104,0,23);
  base.add(comms);

  const staging = new THREE.Group();
  staging.name = 'Грузовик и пусковая рама';
  base.add(staging);
  const truck = artModel('truck',{width:3.1,height:3.25,depth:8.8});
  truck.name = 'Пусковой грузовик';
  truck.position.z = -.44;
  truck.userData.slots.cargo.visible = false;
  staging.add(truck);

  // A stylized visual cradle for the game animation.
  const frame = new THREE.Group();
  staging.add(frame);
  block(frame,2.65,.23,5,0,2.54,1.65,MAT.dark,.08);
  for (const x of [-.95,.95]) for (const z of [-.15,2.65]) {
    block(frame,.24,.85,.29,x,2.13,z,MAT.olive,.055);
  }
  for (const side of [-1,1]) {
    beam(frame,V(side*1.12,2.63,2.8),V(side*.62,4.27,-2.55),.085,MAT.steel);
    beam(frame,V(side*1.1,2.66,-.86),V(side*.65,4.16,-2.06),.1,MAT.olive);
    beam(frame,V(side*.87,2.73,3.2),V(side*.47,3.24,2.66),.115,MAT.olive);
    block(frame,.31,.19,.33,side*.63,4.21,-2.46,MAT.rust,.05);
  }
  for (const z of [-1.2,.5,2.4]) {
    beam(frame,V(-.92,3.32-z*.21,z),V(.92,3.32-z*.21,z),.095,MAT.steel);
  }
  const beacon = ball(frame,.12,1.24,3.03,2.84,redLampMat,1,.83,1);
  batchStatic(frame,[beacon]);
  staging.userData.beacon = beacon;

  const signal = new THREE.Group();
  staging.add(signal);
  for (const [x,z] of [[-6,-8],[6,-8],[-8,6],[8,6],[-13,-17],[13,-17]]) {
    cyl(signal,.22,.29,.42,x,.21,z,MAT.dark,12);
    ball(signal,.18,x,.49,z,lampMat,1,.55,1);
  }
  batchStatic(signal);
  base.userData.staging = staging;
  return base;
}
const launchBase = makeLaunchBase();

function updateLaunchPanel() {
  const ready = S.phase === 'preflight';
  const animating = S.phase === 'launching';
  const visible = launch.active && (ready || animating);
  $('launchPanel').classList.toggle('hidden',!visible);
  $('hud').classList.toggle('at-launch',launch.active);
  $('planeLaunchButton').classList.toggle('hidden',!ready);
  $('launchMeter').classList.toggle('hidden',!animating);
  $('mobileControls').classList.toggle('hidden',!touch || isStrike() || S.phase !== 'playing');
  setStrikePanelVisible();
  if (visible) updateLaunchMeter();
  if(operation.live)refreshOperationPanel();
}

function updateLaunchMeter() {
  const ready = S.phase === 'preflight';
  const status = ready ? 'БПЛА НА СТАРТЕ' : launch.elapsed < LAUNCH_IGNITION ? 'РАСКРУТКА ВИНТА' : 'НАБОР ВЫСОТЫ';
  if ($('launchStatus').textContent!==status) $('launchStatus').textContent = status;
  $('launchFill').style.width = `${launch.elapsed/LAUNCH_DURATION*100}%`;
}

function stagePlaneLaunch() {
  launch.active = true;
  launch.elapsed = 0;
  launch.viewTime = 0;
  launch.exhaustIn = 0;
  const {x} = flight.target.origin;
  const z = flight.launchZ;
  launch.truckPosition.set(x,0,z);
  launchBase.userData.staging.position.set(x,0,z-LAUNCH_BASE_Z);
  launch.path = new THREE.CubicBezierCurve3(V(x,3.93,z),V(x,8.4,z-11),V(x,62,z-89),V(x,62,z-181));
  launch.path.getPoint(0,S.position);
  flight.previous.copy(S.position);
  S.velocity.set(0,0,0);
  S.yaw = 0;
  S.pitch = Math.asin(launch.path.getTangent(0,launch.tangent).y);
  flight.lastYaw = flight.bank = 0;
  S.phase = 'preflight';
  setIntelOpen(false);
  $('launchCallsign').textContent = `ПОЛЕВАЯ БАЗА · ВЫЛЕТ ${pad(S.round)} / 10`;
  $('launchTarget').textContent = `${flight.target.name} · ${formatDistance(PLANE_DISTANCE)} · РЕЗЕРВ ${S.droneReserve}`;
  $('eventBanner').classList.remove('show');
  $('toast').textContent = '';
  updateLaunchPanel();
  $('planeLaunchButton').focus?.({preventScroll:true});
}

function triggerPlaneLaunch() {
  if (S.phase !== 'preflight' || !launch.active) return false;
  S.phase = 'launching';
  AudioFX.init();
  AudioFX.burst(.8,.24,330,'tone');
  updateLaunchPanel();
  capturePointer();
  return true;
}

function updateLaunchSequence(dt) {
  const previous = launch.elapsed;
  launch.elapsed = Math.min(LAUNCH_DURATION,previous+dt);
  const time = launch.elapsed;
  const t = clamp((time-LAUNCH_IGNITION)/(LAUNCH_DURATION-LAUNCH_IGNITION),0,1);
  flight.previous.copy(S.position);
  launch.path.getPoint(t,S.position);
  if (t > 0) S.pitch = Math.asin(launch.path.getTangent(t,launch.tangent).y);

  if (previous < LAUNCH_IGNITION && time >= LAUNCH_IGNITION) {
    const ignition = launch.truckPosition.clone().add(V(0,3.22,2.1));
    explosion(ignition,1.45,true);
    emit(ignition,16,1,1.08);
    AudioFX.boom(.69);
    AudioFX.burst(.75,.62,1350);
  }
  launch.exhaustIn -= dt;
  if (t > 0 && t < .63 && launch.exhaustIn <= 0) {
    launch.exhaustIn = .045;
    const exhaust = launch.point.copy(S.position).addScaledVector(launch.tangent,-2.2);
    emit(exhaust,3,1,lerp(.6,.29,t));
    if (t < .38) {
      emit(exhaust,7,0,lerp(1,.43,t));
      pulseLight(exhaust,lerp(600,90,t),.105);
    }
  }
  if (time < LAUNCH_DURATION) {
    updateLaunchMeter();
    return;
  }
  launch.active = false;
  S.phase = 'playing';
  S.pitch = 0;
  S.velocity.set(0,0,-planeSpeed(S.position.z-flight.target.origin.z));
  flight.previous.copy(S.position);
  flight.lastYaw = S.yaw;
  chaseReady = false;
  updateLaunchPanel();
  updateHUD();
  banner('БПЛА В ВОЗДУХЕ','Полевой рубеж позади. Первый город впереди.',4);
  toast(touch ? 'Свайп — курс и высота. Газ и тормоз — скорость.' : 'Мышь — курс и высота. W — газ, S — тормоз. V — камера.',6);
  if (!touch && canvas.requestPointerLock && document.pointerLockElement!==canvas) $('captureHint').classList.remove('hidden');
}

function planeChaseDistance() {
  return Math.max(9.3,7.6/camera.aspect);
}

function viewPlaneLaunch(dt) {
  launch.viewTime += dt;
  const time = launch.viewTime;
  const t = clamp((launch.elapsed-LAUNCH_IGNITION)/(LAUNCH_DURATION-LAUNCH_IGNITION),0,1);
  const orbit = THREE.MathUtils.smoothstep(t,0,.68);
  const blend = THREE.MathUtils.smoothstep(t,.67,1);
  const azimuth = lerp(2.16,.10,orbit);
  const framing = clamp(.94/camera.aspect,1,2.4);
  const chaseDistance = planeChaseDistance();
  const orbitRadius = lerp(13.7*framing,chaseDistance+.7,orbit);
  const offset = launch.cameraOffset.set(Math.sin(azimuth)*orbitRadius,lerp(4.2,4.8,orbit),Math.cos(azimuth)*orbitRadius);
  offset.x += Math.sin(time*.72)*.75*(1-orbit);
  const thirdPerson = S.droneView === 'third';
  const forward = cameraForward();
  const finalOffset = thirdPerson ? forward.clone().multiplyScalar(-chaseDistance).add(V(0,3.35,0)) : V();
  offset.lerp(finalOffset,blend);
  const shake = Math.min(.21,S.shake)*Math.sin(time*51);
  camera.position.copy(S.position).add(offset);
  if (launch.elapsed>=LAUNCH_IGNITION) camera.position.y += shake;
  const look = launch.look.copy(S.position).add(V(0,-.6,-.6));
  look.lerp(S.position.clone().addScaledVector(forward,thirdPerson?80:25),blend);
  camera.lookAt(look);
  camera.fov = lerp(57,thirdPerson?68:76,blend);
  camera.near = .35;
  planeAircraft.visible = thirdPerson || offset.lengthSq()>7.5;
  planeAircraft.position.copy(S.position);
  planeAircraft.rotation.set(S.pitch,0,0,'YXZ');
  spinProps(planeAircraft,dt*lerp(7,82,clamp(launch.elapsed/.93,0,1)));
  quadAircraft.visible = false;
  weaponRig.visible = false;
  launchBase.userData.staging.userData.beacon.material = Math.sin(time*6)>.25 ? lampMat : redLampMat;
}

const routeEncounters = [
  {z:14150,type:'flak',title:'РАЗРЫВЫ ВПЕРЕДИ',text:'Вспышки над полями перед Ветрогорском.'},
  {z:11510,type:'fire',title:'ЗАРЕВО У ДОРОГИ',text:'У просёлка видны вспышки и дым.',side:-1},
  {z:9680,type:'flak',title:'РАЗРЫВЫ НАД ЛЕСОМ',text:'Огонь с обеих сторон маршрута.'},
  {z:6670,type:'fire',title:'ДЫМ НАД ПОЛЯМИ',text:'У дороги горит техника.',side:1},
  {z:4780,type:'flak',title:'РАЗРЫВЫ ВПЕРЕДИ',text:'Вспышки на подступах к городу.'},
  {z:1770,type:'flak',title:'ПОСЛЕДНИЙ РУБЕЖ',text:'Разрывы вдоль подлёта к базе.'}
];
const wreckMaterial = new THREE.MeshStandardMaterial({color:0x4d4a41,map:artTexture('metal'),roughness:.92});
for (const encounter of routeEncounters.filter(event=>event.type==='fire')) {
  encounter.wrecks = [-106,-179].map((offset,index)=>{
    const x = encounter.side*(33+index*49);
    const z = encounter.z+offset;
    const y = terrainHeight(x,z);
    const wreck = artModel(index===0?'truck':'pickup',{depth:index===0?8.4:5.1});
    wreck.position.set(x,y,z);
    wreck.rotation.set(.035,encounter.side*(.7+index*.4),encounter.side*.12);
    wreck.traverse(part=>{if(part.isMesh)part.material=wreckMaterial;});
    approachWorld.add(wreck);
    return V(x,y+2.05,z);
  });
}
const routeAction = {next:0, elapsed:0, event:null, effects:[], lastNearMiss:-100};

function resetRouteAction(z = Infinity) {
  const next = routeEncounters.findIndex(event=>event.z<z);
  routeAction.next = next<0 ? routeEncounters.length : next;
  routeAction.event = null;
  routeAction.effects.length = 0;
  routeAction.lastNearMiss = -100;
}

function updateRouteAction(dt) {
  const next = routeEncounters[routeAction.next];
  if (next && S.position.z <= next.z) {
    routeAction.next++;
    routeAction.event = next;
    routeAction.elapsed = 0;
    routeAction.effects = Array.from({length:next.wrecks?.length||4},(_,index)=>{
      const side = (index+S.round)%2===0 ? -1 : 1;
      const x = clamp(S.position.x+side*(36+index*15),-278,278);
      const z = next.z - 110 - index*66;
      const y = clamp(S.position.y+[-10,18,5,26][index],9,141);
      return {point:next.wrecks?.[index]||V(x,y,z), at:.28+index*.58, nextSmoke:0, done:false};
    });
    if (next.type==='flak') S.defenseSurgeUntil = S.clock+5.2;
    banner(next.title,next.text,3.8);
    AudioFX.burst(.18,.24,740,'tone');
  }
  const event = routeAction.event;
  if (!event) return;
  routeAction.elapsed += dt;
  for (const effect of routeAction.effects) {
    const age = routeAction.elapsed-effect.at;
    if (age<0) continue;
    if (!effect.done) {
      effect.done = true;
      explosion(effect.point,event.type==='flak'?1.5:1.8);
      emit(effect.point,10,1,1.05);
    }
    if (event.type==='fire' && age<5.5 && age>=effect.nextSmoke) {
      effect.nextSmoke = age+.21;
      emit(effect.point,4,1,1.6);
      emit(effect.point,5,0,.6);
    }
  }
  if (routeAction.elapsed>7) {
    routeAction.event = null;
    routeAction.effects.length = 0;
  }
}

function flightPan(point) {
  const dx = point.x-S.position.x, dz = point.z-S.position.z;
  return clamp((dx*Math.cos(S.yaw)+dz*Math.sin(S.yaw))/92,-.95,.95);
}

function showFlightNearMiss(point) {
  if (S.clock-routeAction.lastNearMiss < 1.3) return;
  routeAction.lastNearMiss = S.clock;
  const pan = flightPan(point);
  AudioFX.burst(.2,.24,2500,'noise',pan);
  AudioFX.burst(.13,.1,195,'tone',pan);
  S.shake = Math.max(S.shake,.08);
  const effect = $('nearMiss');
  effect.className = 'near-miss '+(pan<0?'left':'right');
  void effect.offsetWidth;
  effect.classList.add('show');
  toast('ТРАССЕР ПРОШЁЛ РЯДОМ',1.05);
}

const contactMarkers = ['helicopter','helicopter','missile'].map(type=>{
  const element = document.createElement('div');
  element.className = `flight-contact ${type} hidden`;
  element.innerHTML = '<i class="contact-glyph"></i><span></span>';
  $('flightContacts').appendChild(element);
  return element;
});
const contactViewPoint = V();

function updateFlightContacts() {
  const airborne = isPlane() && S.phase==='playing' && !flight.impacted;
  if (airborne) camera.updateMatrixWorld(true);
  const nearestMissile = airborne && hostileMissiles.reduce((nearest,missile)=>
    !nearest || nearest.pos.distanceToSquared(S.position)>missile.pos.distanceToSquared(S.position) ? missile : nearest,null);
  const patrol = airborne ? routeHelicopters.filter(h=>h.tracking) : [];
  const points = [patrol[0]?.model.position,patrol[1]?.model.position,nearestMissile?.pos];
  for (const [index,marker] of contactMarkers.entries()) {
    const point = points[index];
    const distance = point ? point.distanceTo(S.position) : Infinity;
    const isMissile = index===2;
    const visible = distance < (isMissile?740:840);
    marker.classList.toggle('hidden',!visible);
    if (!visible) continue;
    const view = contactViewPoint.copy(point).applyMatrix4(camera.matrixWorldInverse);
    const behind = view.z>=0;
    const side = view.x<0 ? -1 : 1;
    view.applyMatrix4(camera.projectionMatrix);
    const x = behind ? innerWidth*(side<0?0:1) : innerWidth*(view.x*.5+.5);
    const y = behind ? innerHeight*.45 : innerHeight*(.5-view.y*.5);
    const xInset = isMissile ? 50 : 62;
    const top = touch ? Math.min(112,innerHeight*.25) : 115;
    const bottom = innerHeight-(touch?Math.min(106,innerHeight*.25):90);
    const offscreen = behind || x<xInset || x>innerWidth-xInset || y<top || y>bottom;
    marker.classList.toggle('offscreen',offscreen);
    marker.style.left = `${clamp(x,xInset,innerWidth-xInset)}px`;
    marker.style.top = `${clamp(y,top,bottom)}px`;
    marker.children[0].textContent = offscreen ? (x<xInset?'‹':x>innerWidth-xInset?'›':y<top?'↑':'↓') : '';
    marker.children[1].textContent = `${isMissile?'РАКЕТА':'ВЕРТОЛЁТ'} · ${Math.round(distance/5)*5} м`;
  }
}

const droneCrash = {wreck:null,elapsed:0,duration:2.25,point:V(),near:V(),far:V(),look:V(),ram:false};
const wrecks = new Map();

// Cut the indexed triangles of the equipped GLB into rigid sections. Keep its
// original UVs, surface material and rotors; only the index lists are new.
function prepareDroneWreck(plane) {
  const name = plane ? 'plane' : 'quad';
  if (wrecks.has(name)) return wrecks.get(name);
  const asset = artAsset(name);
  const scale = artScale(asset,{width:plane ? 8.4 : 2.7*1.45}).x;
  const pivots = plane
    ? [V(0,0,-.44),V(-2.05,.17,.10),V(2.05,.17,.10),V(0,.25,1.7)]
    : [V(0,0,-.08),V(-.53,.08,-.41),V(.53,.08,-.41),V(-.53,.08,.45),V(.53,.08,.45)];
  const root = new THREE.Group();
  root.name = plane ? 'Обломки крыла и фюзеляжа' : 'Обломки рамы и роторов';
  root.visible = false;
  scene.add(root);
  const pieces = pivots.map(pivot=>{
    const group = new THREE.Group();
    root.add(group);
    group.scale.setScalar(scale);
    return {group,pivot,velocity:V(),spin:V(),smoke:0};
  });
  function section(x,z) {
    if (plane) return z>.98 ? 3 : Math.abs(x)>.79 ? (x<0?1:2) : 0;
    return Math.abs(x)<.26 ? 0 : 1+Number(x>0)+2*Number(z>0);
  }
  for (const node of asset.nodes) {
    const offset = V().fromArray(node.position);
    for (const {geometry,material} of node.parts) {
      const index = geometry.index, position = geometry.attributes.position;
      const lists = pieces.map(()=>[]);
      for (let i=0;i<index.count;i+=3) {
        const a=index.getX(i), b=index.getX(i+1), c=index.getX(i+2);
        const x=(position.getX(a)+position.getX(b)+position.getX(c))/3+offset.x;
        const z=(position.getZ(a)+position.getZ(b)+position.getZ(c))/3+offset.z;
        // Keep each moving GLB part (propeller or rotor) attached to its hub.
        lists[node.axis ? section(offset.x,offset.z) : section(x,z)].push(a,b,c);
      }
      lists.forEach((indices,i)=>{
        if (!indices.length) return;
        const skin = new THREE.BufferGeometry();
        for (const [key,attribute] of Object.entries(geometry.attributes)) skin.setAttribute(key,attribute);
        skin.setIndex(indices);
        const panel = new THREE.Mesh(skin,material);
        panel.position.copy(offset).sub(pivots[i]);
        panel.frustumCulled = false;
        pieces[i].group.add(panel);
      });
    }
  }
  const wreck = {root,pieces,scale};
  wrecks.set(name,wreck);
  return wreck;
}

function resetDroneCrash() {
  if (droneCrash.wreck) droneCrash.wreck.root.visible = false;
  droneCrash.wreck = null;
  droneCrash.elapsed = 0;
  $('hud').classList.remove('impact-view');
}

function explodeDrone(point,velocity,power) {
  const grounded = point.y-terrainHeight(point.x,point.z)<2.8;
  explosion(point,power,false,grounded);
  const drift = velocity ? velocity.clone().multiplyScalar(.12).clampLength(0,5.5) : V();
  const count = touch ? 7 : 12;
  for (let i=0;i<count;i++) {
    const angle=(i+Math.random()*.6)*TAU/count, speed=rnd(3,9)*power;
    const dx=Math.cos(angle)*speed+drift.x, dz=Math.sin(angle)*speed+drift.z;
    const dy=rnd(grounded?1.5:-2.7,6.5)*power;
    writeParticle(3,point.x,point.y+.08,point.z,dx,dy,dz,rnd(.55,1.4)*power,rnd(.22,.68),1.35,.96,.73);
  }
}

function beginDroneCrashView(point,velocity) {
  const shot = droneCrash;
  shot.point.copy(point);
  shot.elapsed = 0;
  shot.wreck = prepareDroneWreck(isPlane());
  shot.wreck.root.visible = true;
  const groundY = terrainHeight(point.x,point.z);
  const grounded = point.y-groundY<2.8;
  const orientation = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(isPlane()?S.pitch:S.pitch*.28,S.yaw,isPlane()?flight.bank:0,'YXZ'));
  const carry = velocity.clone().multiplyScalar(.16).clampLength(0,7);
  for (const [i,piece] of shot.wreck.pieces.entries()) {
    const {group,pivot} = piece;
    group.position.copy(pivot).multiplyScalar(shot.wreck.scale).applyQuaternion(orientation).add(point);
    group.quaternion.copy(orientation);
    piece.velocity.copy(pivot).setY(0).normalize().multiplyScalar(i===0?2.6:rnd(4.0,6.6))
      .applyQuaternion(orientation).add(carry);
    piece.velocity.y = (grounded ? rnd(3.5,7.4) : rnd(-1.5,4.0)) + Math.max(0,carry.y);
    piece.spin.set(rnd(-3,3),rnd(-3,3),rnd(-4.8,4.8));
    piece.smoke=i*.04;
  }
  // Frame the contact from the incoming side, including portrait screens. If a
  // nearby wall blocks that shot, try a few raised, unobstructed viewpoints.
  const back = velocity.clone().setY(0);
  if (back.lengthSq()<.1) back.set(-Math.sin(S.yaw),0,-Math.cos(S.yaw));
  back.normalize().negate();
  shot.look.copy(point); shot.look.y+=.7;
  const radius = (isPlane()?13:9)*clamp(1/camera.aspect,1,1.8);
  const up = V(0,1,0),candidate = V();
  let best = -Infinity;
  for (const [angle,lift] of [[.28,.43],[-.36,.48],[.77,.68],[-.88,.8],[0,1.5]]) {
    candidate.copy(back).applyAxisAngle(up,angle).multiplyScalar(radius*1.42).add(point);
    candidate.y = Math.max(point.y+radius*lift,terrainHeight(candidate.x,candidate.z)+2.7);
    const hit = coverDistance(candidate,shot.look);
    const length = candidate.distanceTo(shot.look);
    const score = hit/length;
    if (score>best) { best=score; shot.far.copy(candidate); }
    if (hit>=length-1.5) break;
  }
  shot.near.copy(shot.far).lerp(point,.32);
  quadAircraft.visible = planeAircraft.visible = weaponRig.visible = false;
  $('hud').classList.add('impact-view');
  explodeDrone(point,velocity,isPlane()?1.65:1.16);
}

function viewDroneCrash() {
  const shot = droneCrash, t = shot.elapsed;
  camera.near = .24;
  camera.fov = 62;
  camera.position.lerpVectors(shot.near,shot.far,1-Math.exp(-t*1.8));
  const tremor = .16*Math.exp(-t*7);
  camera.position.x += Math.sin(t*41)*tremor;
  camera.position.y += Math.sin(t*57)*tremor;
  camera.lookAt(shot.look.x,shot.look.y+Math.min(t,1.6)*.5,shot.look.z);
}

function updateDroneCrash(dt) {
  const shot = droneCrash;
  shot.elapsed += dt;
  // Falling panels leave short, separate ember trails after the initial flash.
  for (const [i,piece] of shot.wreck.pieces.entries()) {
    const {group,velocity,spin}=piece, p=group.position;
    p.addScaledVector(velocity,dt);
    velocity.y -= dt*10.8;
    const floor=terrainHeight(p.x,p.z)+.17;
    if (p.y<=floor && velocity.y<0) {
      if (velocity.y<-3) emitDustFront(p,2,.24);
      p.y=floor;
      velocity.y*=-.19;
      const friction=Math.exp(-dt*15);
      velocity.x*=friction; velocity.z*=friction;
      spin.multiplyScalar(friction);
    }
    group.rotation.x+=spin.x*dt;
    group.rotation.y+=spin.y*dt;
    group.rotation.z+=spin.z*dt;
    piece.smoke-=dt;
    if (piece.smoke<=0 && shot.elapsed<(i===0?1.9:.85+i*.07)) {
      piece.smoke=i===0?.10:.16;
      writeParticle(4,p.x,p.y+.2,p.z,velocity.x*.09,rnd(1.1,2),velocity.z*.09,
        i===0?1.85:.88,rnd(1.15,2.15),.63,.67,.68);
      if (i===0 || shot.elapsed<.52) writeParticle(3,p.x,p.y+.18,p.z,0,1.2,0,
        i===0?1.3:.65,rnd(.29,.52),1.38,.93,.74);
    }
  }
  if (shot.elapsed>=shot.duration) finishDroneCrash();
}

// The two launch profiles use authored animation curves and fictional game balance.
const STRIKE_PROFILES = {
  salvo: {title:'Залп РСЗО',shots:3,damage:59,splash:12,duration:4.2,reload:3.6,color:'#ebbd7d'},
  ballistic: {title:'Баллистическая',shots:1,damage:204,splash:18,duration:7.4,reload:5.4,color:'#ed8d67'}
};
const STRIKE_ORIGIN = V(0,2.5,124);
const STRIKE_MAP = {left:-270,right:270,near:160,far:-900};
const STRIKE_DRIVE_KEYS = {
  KeyW:'forward',ArrowUp:'forward',KeyS:'back',ArrowDown:'back',
  KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right'
};
const strikeTouch = {drive:null,look:null,steer:0,throttle:0};
const strikeYardCover = [];
const strikeSlabs = [];
const strikeWorld = new THREE.Group();
// matrixAutoUpdate disabled temporarily for debug

strikeWorld.name = 'Ударная операция';
strikeWorld.visible = false;
scene.add(strikeWorld);

function makeStrikePosition() {
  const yard = new THREE.Group();
  yard.name = 'Позиция расчёта';
  yard.position.z = STRIKE_ORIGIN.z;
  strikeWorld.add(yard);
  strikeSlabs.push(block(yard,48,.46,43,0,-.04,2,MAT.concrete,.6));
  addArtInstances(yard,'sandbag',[-1,1].flatMap(side=>[1.5,6,10.5].map(z=>({
    x:side*9,z,height:.95,yaw:Math.PI*.5
  }))));
  const comms = artModel('radar',{depth:6});
  comms.position.set(-17,.22,8);
  yard.add(comms);
  const depot = artModel('warehouse',{width:14,height:6,depth:12});
  depot.position.set(15,.22,14);
  yard.add(depot);
  strikeYardCover.push(comms,depot);

  const salvo = makeMLRS();
  const rack = salvo.userData.slots.pitch;
  const turret = new THREE.Group();
  turret.position.copy(rack.position);
  rack.parent.add(turret);
  turret.add(rack);
  rack.position.set(0,0,0);
  strikeWorld.add(salvo);
  const chassis = artModel('heavy',{depth:8.4});
  const platform = chassis.userData.slots.pitch;
  strikeWorld.add(chassis);
  return {
    salvo:{root:salvo,pivot:rack,turret,recoilLeft:0,stowed:.12,raised:.64,
      ports:[V(-.32,.34,-2.35),V(.32,.34,-2.35),V(-.75,-.04,-2.35)]},
    ballistic:{root:chassis,pivot:platform,recoilLeft:0,stowed:0,raised:1.08,ports:[V(0,.16,-2.19)]}
  };
}

function makeStrikeBase(title, x, z, firstRound, rounds, tier) {
  const root = new THREE.Group();
  root.name = title;
  root.position.set(x,0,z);
  strikeWorld.add(root);
  const base = {title,x,z,firstRound,rounds,root,objectives:[],extras:[],defenses:[]};
  strikeSlabs.push(block(root,118,.44,103,0,-.04,1,MAT.concrete,.6));
  fence(root,0,0,126,112);
  const structures = [
    ['radar','РАДАРНЫЙ ПОСТ',-33,25,102], ['warehouse','СКЛАД СНАБЖЕНИЯ',18,28,117],
    ['hq','КОМАНДНЫЙ ПУНКТ',-7,-14,135], ['fuel','ТОПЛИВНЫЙ СКЛАД',38,-8,116],
    ['warehouse','РЕМОНТНЫЙ АНГАР',-40,-27,131], ['sam','МАШИНА СВЯЗИ',25,-35,106],
    ['radar','РЕЗЕРВНАЯ РЛС',-35,-4,133], ['hq','ШТАБ РЕЗЕРВА',-5,-39,149]
  ];
  const extraStructures = [
    ['fuel','РЕЗЕРВУАР',-79,28,86],
    ['warehouse','ТОПЛИВНЫЙ ПУНКТ',80,-26,95,true],
    ['warehouse',['МЕХАНИЧЕСКИЙ ЦЕХ','СКЛАД ЗАПЧАСТЕЙ','СБОРОЧНЫЙ ЦЕХ'][tier],-80,-23,105],
    ['radar','УЗЕЛ СВЯЗИ',28,70,82],
    ['hq',['ДИСПЕТЧЕРСКАЯ','ЭНЕРГОБЛОК','ПУНКТ УПРАВЛЕНИЯ'][tier],77,34,108]
  ];
  const addBuilding = ([model,name,dx,dz,hp,fuel],index,extra) => {
    const target = artModel(model,{
      radar:{depth:8.1},warehouse:{width:15,height:7.5,depth:12},hq:{width:14,height:8,depth:10},
      fuel:{width:11},sam:{depth:7.4}
    }[model]);
    target.position.set(dx,extra?terrainHeight(x+dx,z+dz):.18,dz);
    root.add(target);
    const maxHp = hp+tier*15;
    const list = extra?base.extras:base.objectives;
    list.push({id:`${tier}-${extra?'extra-':''}${index}`,type:'objective',kind:model,extra,
      fuel:model==='fuel'||!!fuel,name,root:target,model:target,
      origin:V(x+dx,2.7,z+dz),radius:5.7,hp:maxHp,maxHp,destroyed:false,fireTimer:0});
  };
  structures.slice(0,rounds*2).forEach((structure,index)=>addBuilding(structure,index,false));
  extraStructures.forEach((structure,index)=>addBuilding(structure,index,true));
  const positions = [[-47,41,'gun'],[46,18,'sam']];
  if (tier===2) positions.push([43,-36,'gun']);
  for (const [index,[dx,dz,kind]] of positions.entries()) {
    const target = makeTurret(kind==='sam');
    target.position.set(dx,.18,dz);
    root.add(target);
    const maxHp = (kind==='sam'?93:72)+tier*10;
    base.defenses.push({id:`${tier}-pvo-${index}`,type:'defense',kind,name:kind==='sam'?'ЗРК ФОРПОСТА':`ПОСТ ПВО ${pad(index+1)}`,
      root:target,model:target,origin:V(x+dx,2.7,z+dz),radius:3.8,hp:maxHp,maxHp,destroyed:false,
      fireTimer:0,cooldown:0,charges:0});
  }
  batchStatic(root,[...base.objectives,...base.extras,...base.defenses].map(target=>target.root));
  return base;
}

const strikeLaunchers = makeStrikePosition();
const strikeBases = [
  makeStrikeBase('Форпост «Гранит»',-121,-260,1,3,0),
  makeStrikeBase('База «Контур»',134,-492,4,3,1),
  makeStrikeBase('Узел «Север»',-133,-724,7,4,2)
];
const strikeRegions = [
  {x:164,z:-128,name:'Посёлок «Липы»',kind:'village'},
  {x:181,z:-350,name:'Сосновый лог',kind:'forest'},
  {x:-212,z:-481,name:'Деревня «Ключи»',kind:'village'},
  {x:177,z:-766,name:'Промквартал «Южный»',kind:'town'}
];
for (const region of strikeRegions) {
  const group = new THREE.Group();
  group.name = region.name;
  strikeWorld.add(group);
  const town = region.kind==='town';
  if (region.kind!=='forest') {
    for (let i=0;i<(town?10:8);i++) {
      const x = region.x+(i%4-1.5)*(town?24:17);
      const z = region.z+(Math.floor(i/4)-.5)*(town?28:22)+(i%2)*3;
      const kind = town?['tower3','walkup','tower','warehouse'][i%4]:i%4===0?'house':'village-house';
      const building = artModel(kind,{width:town?13+i%3*2:8+i%3*1.2});
      building.position.set(x,terrainHeight(x,z),z);
      building.rotation.y = (i%4)*Math.PI*.5;
      group.add(building);
      strikeYardCover.push(building);
    }
  }
  const trees = Array.from({length:region.kind==='forest'?108:36},(_,i)=>{
    const angle = i*2.39996, spread = region.kind==='forest'?61:37;
    const radius = Math.sqrt((i+.8)/(region.kind==='forest'?109:37))*spread;
    return {x:region.x+Math.cos(angle)*radius,z:region.z+Math.sin(angle)*radius,
      height:4.7+(i%7)*1.2,yaw:angle};
  });
  addTreeGrove(group,town?'deciduous':'pine',trees);
}
dressVerge(strikeWorld,{rock:[[-15,94,.68,1.3],[28,83,.76,2.1],[142,-156,.86,.8]],
  shrub:[[-18,96,1.05,.41],[29,82,1.18,1.6],[151,-154,1.42,.9],[-195,-453,1.36,1]]});
const strikeObjectives = strikeBases.flatMap(base=>base.objectives);
const strikeExtras = strikeBases.flatMap(base=>base.extras);
const strikeDefenses = strikeBases.flatMap(base=>base.defenses);
const strikeStructures = [...strikeObjectives,...strikeExtras,...strikeDefenses];
strikeWorld.updateWorldMatrix(true,true);
const strikeCover = [...strikeYardCover.map(root=>({root})),...strikeStructures];
for (const target of strikeCover) target.coverBox = new THREE.Box3().setFromObject(target.root);
const strikeSlabBoxes = strikeSlabs.map(slab=>new THREE.Box3().setFromObject(slab));
const strikeAimBoxes = [...strikeCover,...strikeSlabBoxes.map(coverBox=>({coverBox}))];
const strikePin = new THREE.Group();
const strikePinMaterial = new THREE.MeshBasicMaterial({color:0xf3ba72,transparent:true,opacity:.88,
  depthWrite:false,side:THREE.DoubleSide,toneMapped:false});
const strikePinRing = mesh(new THREE.RingGeometry(2.5,2.9,40),strikePinMaterial,strikePin);
strikePinRing.rotation.x = -Math.PI/2;
strikePinRing.castShadow = false;
strikePinRing.receiveShadow = false;
const strikePinBeacon = cyl(strikePin,.11,.11,3.65,0,1.8,0,strikePinMaterial,7);
strikePinBeacon.castShadow = false;
strikePinBeacon.receiveShadow = false;
strikePin.visible = false;
strikeWorld.add(strikePin);
const strikeCameraEye = V(), strikeCameraLook = V();
const strikeCameraOffset = V(), strikeCameraForward = V(), strikeCameraRight = V(), strikeCameraUp = V();
const strikeSceneNdc = new THREE.Vector2();
const strikeSceneRay = new THREE.Raycaster();
const strikeScenePoint = V(), strikeSceneHit = V();
const strikeSceneBox = new THREE.Box3();
const strikeGroundPlane = new THREE.Plane(V(0,1,0),.12);
const strikeImpactPoint = V(), strikeTangent = V();
const strikePatrolDirection = V();
const strikePaths = [];
const strikeInterceptors = [];
const strikePatrols = [];
const strikeCollapses = [];
const strikeChase = {armed:false,projectile:null,burst:null,returnView:'position'};
const strike = {profile:'salvo',base:strikeBases[0],targets:[],selected:null,mark:null,aim:0,aligning:false,
  inventory:{},job:null,reload:null,view:'position',cameraReady:false,patrolAt:0,patrolId:0,patrolBudget:0,
  intercepted:0,launched:0,landed:0,refresh:0,mapOpen:false,consoleOpen:!touch,
  speed:0,steer:0,dust:0,driving:false,previous:V(),orbit:0,orbitHeight:0,engine:100};

function strikeFloor(x,z) {
  const slab = strikeSlabBoxes.find(box=>x>=box.min.x&&x<=box.max.x&&z>=box.min.z&&z<=box.max.z);
  return slab?.max.y??terrainHeight(x,z);
}

function strikeSurface(x,z) {
  let top = strikeFloor(x,z);
  for (const {coverBox:box,destroyed} of strikeCover) {
    if (!destroyed&&x>=box.min.x&&x<=box.max.x&&z>=box.min.z&&z<=box.max.z) top = Math.max(top,box.max.y);
  }
  return top;
}

function strikeVehicleBlocked(x,z) {
  const radius = 3.6;
  if (strikeCover.some(({coverBox:box,destroyed})=>!destroyed &&
      x>box.min.x-radius && x<box.max.x+radius && z>box.min.z-radius && z<box.max.z+radius)) return true;
  for (const base of (typeof strikeBases!=='undefined'?strikeBases:[])) {
    if (!base.root) continue;
    const dist = Math.hypot(x-base.x, z-base.z);
    if (dist>66 && dist<78 && Math.abs(x-base.x)<90 && Math.abs(z-base.z)<85) return true;
  }
  return false;
}

function clearStrikeAim() {
  strike.aim = 0;
  strike.aligning = false;
}

function strikeDriveInput() {
  const held = {forward:false,back:false,left:false,right:false};
  for (const key of input.keys) {
    const control = STRIKE_DRIVE_KEYS[key];
    if (control) held[control] = true;
  }
  return {drive:(Number(held.forward)-Number(held.back))||strikeTouch.throttle,
    steer:clamp(Number(held.left)-Number(held.right)+strikeTouch.steer,-1,1)};
}

function resetStrikeTouch() {
  strikeTouch.drive = strikeTouch.look = null;
  strikeTouch.steer = strikeTouch.throttle = 0;
  $('strikeStick').classList.add('hidden');
}

function strikeInMotion() {
  return strike.driving||Math.abs(strike.speed)>.55||strikeDriveInput().drive!==0;
}

function updateStrikeDrive(dt) {
  const {drive,steer} = strikeDriveInput();
  const accelerated = !strike.job && drive!==0;
  if (accelerated && !strike.driving) {
    if (strike.view==='flight') stopStrikeChase();
    strike.view = 'position';
    clearStrikeAim();
  }
  strike.driving = accelerated;
  strike.steer = lerp(strike.steer,accelerated||Math.abs(strike.speed)>.55?steer:0,1-Math.exp(-dt*8));
  const braking = accelerated && drive<0 && strike.speed>0;
  const engineFactor = .42+.58*strike.engine/100;
  const targetSpeed = accelerated && !braking ? (drive>0?21+S.upgrades.drive*1.4:9)*drive*engineFactor : 0;
  strike.speed = lerp(strike.speed,targetSpeed,1-Math.exp(-dt*(braking?9.5:accelerated?2.5:5.4)));
  if (Math.abs(strike.speed)<.08) strike.speed = 0;
  S.yaw += strike.steer*clamp(strike.speed/8,-.9,1.12)*dt;
  strike.previous.copy(S.position);
  const {x,y,z} = S.position;
  const {left,right,near,far} = STRIKE_MAP;
  const nextX = clamp(x-Math.sin(S.yaw)*strike.speed*dt,left+3,right-3);
  const nextZ = clamp(z-Math.cos(S.yaw)*strike.speed*dt,far+3,near-3);
  if (!strikeVehicleBlocked(nextX,z)) S.position.x = nextX;
  if (!strikeVehicleBlocked(S.position.x,nextZ)) S.position.z = nextZ;
  // Wheel rotation based on distance traveled
  const traveled = Math.hypot(S.position.x-x, S.position.z-z);
  if (traveled > 0.01 && strikeLaunchers) {
    const active = strikeLaunchers[strike.profile] || strikeLaunchers.salvo;
    if (active && active.root) {
      const spin = traveled * 2.1;
      if (active.root.userData && active.root.userData.props && active.root.userData.props.length) {
        for (const prop of active.root.userData.props) {
          const axis = prop.userData.spinAxis || 'x';
          prop.rotation[axis] += spin;
        }
      } else {
        active.root.traverse(obj => {
          if (!obj.isMesh || !obj.geometry || obj.position.y >= 1.2) return;
          if (!obj.geometry.boundingSphere) obj.geometry.computeBoundingSphere();
          const r = obj.geometry.boundingSphere?.radius || 0;
          if (r > 0.25 && r < 1.1) obj.rotation.x += spin * 0.8;
        });
      }
    }
  }
  const floor = strikeFloor(S.position.x,S.position.z)+STRIKE_ORIGIN.y;
  S.position.y = lerp(y,floor,1-Math.exp(-dt*13));
  S.velocity.set(S.position.x-x,S.position.y-y,S.position.z-z).multiplyScalar(1/Math.max(dt,.001));
  strike.dust -= dt;
  if (S.velocity.lengthSq()>49&&strike.dust<=0) {
    strike.dust = .12;
    emit(V(S.position.x+Math.sin(S.yaw)*2,S.position.y-2.3,S.position.z+Math.cos(S.yaw)*2),2,1,.28);
  }
}

function normalizeStrikeProfile(value) {
  return value==='ballistic'?'ballistic':'salvo';
}
let strikePreset = normalizeStrikeProfile(safeRead('rubezhStrikeProfile'));

function strikeCapacity(profile) {
  return profile==='salvo'?6+Math.floor(S.upgrades.service/2)*3:1+Math.floor(S.upgrades.service/3);
}

function strikeLiveTargets() {
  return [...strike.targets,...strike.base.extras,...strike.base.defenses,...strikePatrols]
    .filter(target=>!target.destroyed&&strikeTargetRevealed(target));
}

function disposeStrikeModel(model) {
  model.removeFromParent();
  model.traverse(disposeModelPart);
}

function clearStrikeCombat() {
  closeStrikeMap();
  clearStrikeMission();
  stopStrikeChase();
  for (const collapse of strikeCollapses) settleStrikeCollapse(collapse);
  strikeCollapses.length = 0;
  for (const flight of [...strikePaths,...strikeInterceptors]) disposeStrikeModel(flight.model);
  for (const patrol of strikePatrols) disposeStrikeModel(patrol.root);
  strikePaths.length = strikeInterceptors.length = strikePatrols.length = 0;
  strike.job = strike.reload = null;
  for (const launcher of Object.values(strikeLaunchers)) launcher.recoilLeft=0;
  strike.mark = strike.selected = null;
  strike.targets = [];
  strikePin.visible = false;
  clearStrikeAim();
}

function setStrikePreset(profile) {
  strikePreset = normalizeStrikeProfile(profile);
  $('strikePreset').value = strikePreset;
  safeStore('rubezhStrikeProfile',strikePreset);
  if (S.phase==='menu') showHangarEquipment();
}

function configureStrikeMenu(active) {
  $('strikeSetup').classList.toggle('hidden',!active);
  $('strikePreset').value = strikePreset;
  $('menu').classList.toggle('strike-config',active);
}

function setStrikeProfile(profile) {
  if (!isStrike() || S.phase!=='playing' || strike.job || strike.reload || strikeInMotion()) return false;
  const next = normalizeStrikeProfile(profile);
  if (next===strike.profile) return true;
  strike.profile = next;
  clearStrikeAim();
  setStrikePreset(next);
  AudioFX.confirm();
  updateStrikePanel();
  return true;
}

function setStrikePanelVisible() {
  const active = isStrike()&&S.phase==='playing';
  $('strikePanel').classList.toggle('hidden',!active);
  if (!active) closeStrikeMap();
}

function strikeTargetAt(point) {
  for (const target of strikeLiveTargets()) {
    const box = target.coverBox;
    if (box && point.x>=box.min.x&&point.x<=box.max.x&&point.z>=box.min.z&&point.z<=box.max.z) return target;
    if (Math.hypot(point.x-target.origin.x,point.z-target.origin.z)<=target.radius) return target;
  }
  return null;
}

function setStrikeMark(point) {
  if (!isStrike() || S.phase!=='playing' || strike.job) return false;
  const {left,right,near,far} = STRIKE_MAP;
  if (!(point.x>=left&&point.x<=right&&point.z>=far&&point.z<=near)) return false;
  if (strike.mark && Math.hypot(strike.mark.x-point.x,strike.mark.z-point.z)<.08) return true;
  strike.selected = strikeTargetAt(point);
  const top = strikeSurface(point.x,point.z);
  strike.mark = V(point.x,Math.max(top+.2,strike.selected?.origin.y??top),point.z);
  strikePin.position.copy(strike.mark).setY(top+.28);
  clearStrikeAim();
  if (!strike.consoleOpen) {
    strike.consoleOpen = true;
    updateStrikeControls();
  }
  AudioFX.burst(.08,.19,660,'tone');
  updateStrikePanel();
  return true;
}

function chooseStrikeTarget(target) {
  return strikeLiveTargets().includes(target) && setStrikeMark(target.origin);
}

function cycleStrikeTarget(step) {
  const list = strikeLiveTargets();
  if (!list.length) return;
  const index = list.indexOf(strike.selected);
  chooseStrikeTarget(list[index<0?0:(index+step+list.length)%list.length]);
}

function aimStrike() {
  if (!isStrike() || S.phase!=='playing' || !strike.mark || strike.aligning || strike.aim===1 ||
      strike.job || strike.reload || strikeInMotion()) return false;
  strike.aim = 0;
  strike.aligning = true;
  AudioFX.burst(.24,.22,340,'tone');
  updateStrikePanel();
  return true;
}

function fireStrike() {
  if (!isStrike() || S.phase!=='playing' || strike.job || strike.reload || strike.aim<1 ||
      !strike.mark || strikeInMotion()) return false;
  const profile = STRIKE_PROFILES[strike.profile];
  const count = Math.min(profile.shots,strike.inventory[strike.profile]);
  if (count<=0) return false;
  strike.inventory[strike.profile] -= count;
  strike.job = {profile:strike.profile,point:strike.mark.clone(),count,shot:0,next:0};
  strike.speed = 0;
  clearStrikeAim();
  updateStrikeLauncher(0,true);
  AudioFX.init();
  updateStrikePanel();
  return true;
}

function reloadStrike() {
  if (!isStrike() || S.phase!=='playing' || strike.reload || strike.job || strike.inventory[strike.profile]>=strikeCapacity(strike.profile)) return false;
  const time = Math.max(1.5,STRIKE_PROFILES[strike.profile].reload-S.upgrades.service*.32);
  strike.reload = {profile:strike.profile,left:time,total:time};
  clearStrikeAim();
  AudioFX.reload();
  updateStrikePanel();
  return true;
}

function beginStrikeRound() {
  strike.base = strikeBases.find(base=>S.round>=base.firstRound&&S.round<base.firstRound+base.rounds);
  const pair = 2*(S.round-strike.base.firstRound);
  strike.targets = strike.base.objectives.slice(pair,pair+2);
  S.activeObjectives = strike.targets;
  strike.selected = strike.mark = null;
  clearStrikeAim();
  strike.inventory = Object.fromEntries(Object.keys(STRIKE_PROFILES).map(key=>[key,strikeCapacity(key)]));
  strike.view = 'position';
  strike.cameraReady = false;
  strike.orbit = strike.orbitHeight = 0;
  strike.patrolAt = 5.3;
  strike.patrolId = 0;
  strike.patrolBudget = 1+Number(S.round>=4)+Number(S.round>=8);
  strike.intercepted = strike.launched = strike.landed = strike.refresh = 0;
  strike.alert = 0;
  strike.counterBatteryAt = 0;
  for (const defense of strike.base.defenses) {
    defense.cooldown = 0;
    defense.maxCharges = defense.kind==='sam' ? 2 + Number(S.round>=6) : 2 + Math.floor(S.round/4);
    defense.charges = defense.maxCharges;
    defense.reloadTime = defense.kind==='sam' ? 18 + Math.max(0, 8-S.round) : 11 + Math.max(0, 6-S.round*0.6);
    defense.reloadProgress = 0;
    defense.suppressed = false;
  }
  strike.speed = strike.steer = strike.dust = 0;
  strike.driving = false;
  const spawn = startStrikeMission();
  S.position.copy(spawn).setY(STRIKE_ORIGIN.y+strikeFloor(spawn.x,spawn.z));
  strike.previous.copy(S.position);
  S.velocity.set(0,0,0);
  S.yaw = 0;
  S.pitch = 0;
  updateStrikeLauncher(0,true);
  updateStrikePanel();
}

function strikeProgress() {
  return `${strikeObjectives.filter(target=>target.destroyed).length} / ${strikeObjectives.length}`;
}

function saveStrike() {
  return {profile:strike.profile,objectives:strikeObjectives.map(target=>target.hp),
    defenses:strikeDefenses.map(target=>target.hp),extras:strikeExtras.map(target=>target.hp),
    craters:saveStrikeCraters(),engine:strike.engine};
}

function loadStrike(save) {
  strike.profile = normalizeStrikeProfile(save?.profile??strikePreset);
  strike.engine = Number.isFinite(save?.engine)?clamp(save.engine,35,100):100;
  for (const [targets,points] of [[strikeObjectives,save?.objectives],[strikeDefenses,save?.defenses],[strikeExtras,save?.extras]]) {
    if (!Array.isArray(points)) continue;
    for (let i=0;i<Math.min(points.length,targets.length);i++) {
      const hp = Number(points[i]);
      if (!Number.isFinite(hp)) continue;
      targets[i].hp = clamp(hp,0,targets[i].maxHp);
      if (targets[i].hp===0) destroyStructure(targets[i],true);
    }
  }
  loadStrikeCraters(save?.craters);
}

function arcStrikeProjectile(job) {
  const heavy = job.profile==='ballistic';
  const profile = STRIKE_PROFILES[job.profile];
  const launcher = strikeLaunchers[job.profile];
  const start = launcher.pivot.localToWorld(launcher.ports[job.shot].clone());
  const end = job.point.clone();
  if (!heavy) {
    const spread = [[0,0],[-3.3,2.4],[3.7,1.9]][job.shot];
    end.add(V(spread[0],0,spread[1]));
    if (job.shot>0) end.y = strikeSurface(end.x,end.z)+.2;
  }
  // Control points stage the rising and falling phases for the camera.
  const first = start.clone().lerp(end,heavy?.10:.25);
  const second = start.clone().lerp(end,heavy?.62:.73);
  first.y += heavy?281:97;
  second.y += heavy?160:68;
  const curve = new THREE.CubicBezierCurve3(start,first,second,end);
  const model = makeDrone('rocket');
  model.name = heavy?'Тяжёлый снаряд':'Снаряд залпа';
  model.scale.setScalar(heavy?1.43:.73);
  strikeWorld.add(model);
  const departure=placeRocketInPort(model,start,launcher.pivot);
  igniteRocketMotor(model,job.profile,start);
  launcher.recoilLeft=.35;
  const threatensBase = Math.abs(end.x-strike.base.x)<100&&Math.abs(end.z-strike.base.z)<92;
  const projectile = {model,curve,departure,profile:job.profile,age:0,duration:profile.duration,
    progress:0,claimed:false,threatensBase,number:job.shot+1,total:job.count};
  strikePaths.push(projectile);
  if (strikeChase.armed && !strikeChase.projectile && !strikeChase.burst) followStrikeProjectile(projectile);
  strike.launched++;
  AudioFX.burst(heavy?.83:.36,heavy?.75:.52,heavy?880:1340);
  AudioFX.burst(heavy?.36:.19,.38,heavy?81:115,'tone');
  S.shake = Math.max(S.shake,heavy?.35:.18);
}

function emitStrikeDust(point,count,size) {
  emitDustFront(point,count,size);
}

function strikeAirburst(point,heavy) {
  const intensity=heavy?1.35:1;
  burstSprites(point,intensity*.82,false);
  pulseLight(point,3700*intensity,.20,6.4*intensity,0xffe5bf);
  blastRing(point,1.16*intensity,.45,0xffddbb);
  const distance=point.distanceTo(camera.position);
  S.shake=Math.max(S.shake,clamp(15/Math.max(distance,12),.03,.39));
  AudioFX.burst(.34,clamp(28/Math.max(distance,22),.09,.62),1800);
}

function strikeGroundBurst(point,heavy) {
  explosion(point,heavy?2.2:1.25,false,true);
}

function finishStrikeProjectile(projectile, intercepted) {
  const index = strikePaths.indexOf(projectile);
  if (index<0) return;
  strikePaths.splice(index,1);
  const point = projectile.model.position.clone();
  disposeStrikeModel(projectile.model);
  if (intercepted) {
    strike.intercepted++;
    strikeAirburst(point,projectile.profile==='ballistic');
    showStrikeBurst(projectile,point,'intercept');
    feedback('miss','ПЕРЕХВАТ','ПВО СБИЛА СНАРЯД');
    return;
  }
  strike.landed++;
  if (!intercepted && strike.landed>=2 && S.waveClock > strike.counterBatteryAt) {
    strike.counterBatteryAt = S.waveClock + 22 + Math.random()*12;
    strike.alert = Math.min(100, strike.alert + 18);
    toast('КОНТРБАТАРЕЙНЫЙ УДАР ВОЗМОЖЕН · СМЕНИ ПОЗИЦИЮ', 4.2);
  }
  const profile = STRIKE_PROFILES[projectile.profile], heavy = projectile.profile==='ballistic';
  const power = profile.damage*(1+S.upgrades.power*.16);
  strikeGroundBurst(point,heavy);
  recordStrikeCrater(point,heavy);
  let hit = false, destroyed = null;
  for (const target of strikeLiveTargets()) {
    const distance = Math.hypot(point.x-target.origin.x,point.z-target.origin.z);
    if (distance>profile.splash+target.radius) continue;
    hit = true;
    hurtStructure(target,Math.round(power*(1-.54*clamp(distance/profile.splash,0,1))),false);
    if (target.destroyed && (!destroyed || target.fuel || !destroyed.fuel&&target.type==='objective')) destroyed = target;
  }
  showStrikeBurst(projectile,destroyed?.origin||point,destroyed?.fuel?'fuel':destroyed?'destroyed':'impact');
  if (!hit) feedback('miss','МИМО','РЯДОМ НЕТ ЦЕЛЕЙ');
}

function startStrikeIntercept(defense, projectile) {
  defense.charges--;
  const baseCd = defense.kind==='sam'?6.4:3.8;
  defense.cooldown = baseCd * (1 + Math.min(0.35, strike.alert*0.006));
  projectile.claimed = true;
  const missile = defense.kind==='sam';
  const model = missile ? makeDrone('rocket') : new THREE.Group();
  model.name = missile?'Перехватчик ПВО':'Зенитная очередь';
  if (missile) model.scale.setScalar(.42);
  else for (let i=0;i<3;i++) {
    const tracer=cyl(model,.06,.06,3.1,(i-1)*.57,(i%2)*.36,i*1.4,helicopterTracerMat,5);
    tracer.rotation.x=Math.PI*.5;
    tracer.castShadow=false;
  }
  const origin = defense.origin.clone().add(V(0,1.8,0));
  const direction = projectile.model.position.clone().sub(origin);
  defense.root.userData.yaw.rotation.y = Math.atan2(-direction.x,-direction.z);
  defense.root.userData.pitch.rotation.x = .63;
  model.position.copy(origin);
  model.quaternion.setFromUnitVectors(missileForward,direction.normalize());
  strikeWorld.add(model);
  strikeInterceptors.push({model,origin,projectile,missile,age:0,duration:missile?.82:.42,trail:0});
  if (missile) igniteRocketMotor(model,'counter',origin);
  else {pulseLight(origin,850,.19,3.4);emit(origin,8,0,.58);}
  AudioFX.burst(missile?.34:.16,.39,1550);
}

function updateStrikeAir(dt) {
  const batch = strike.job;
  if (batch) {
    batch.next -= dt;
    if (batch.next<=0) {
      if (batch.shot>=batch.count) strike.job = null;
      else {
        arcStrikeProjectile(batch);
        batch.shot++;
        batch.next = batch.shot===batch.count?.43:.26;
      }
    }
  }
  for (const projectile of [...strikePaths]) {
    projectile.age += dt;
    projectile.progress = Math.min(1,projectile.age/projectile.duration);
    projectile.curve.getPoint(projectile.progress,projectile.model.position);
    projectile.curve.getTangent(projectile.progress,strikeTangent);
    poseDepartingRocket(projectile.model,projectile.departure,projectile.age,strikeTangent);
    updateRocketMotor(projectile.model,dt);
    if (projectile.progress===1) finishStrikeProjectile(projectile,false);
  }
  // Active interceptors limit (prevents full volley wipe)
  const activeInterceptors = strikeInterceptors.length;
  const maxConcurrent = 2 + Number(S.round>=5) + Number(strike.alert>40);
  for (const defense of strike.base.defenses) {
    defense.cooldown -= dt;
    // Reload charges over time
    if (!defense.destroyed && defense.charges < defense.maxCharges) {
      defense.reloadProgress += dt;
      if (defense.reloadProgress >= defense.reloadTime * (defense.suppressed ? 1.6 : 1)) {
        defense.charges++;
        defense.reloadProgress = 0;
      }
    }
    if (defense.destroyed || defense.cooldown>0 || defense.charges<=0 || activeInterceptors>=maxConcurrent) continue;
    // Prefer later progress for SAM, earlier for guns; higher alert makes them more aggressive
    const alertBonus = Math.min(0.22, strike.alert * 0.004);
    const minProg = defense.kind==='sam' ? 0.52 - alertBonus : 0.36 - alertBonus*0.7;
    const candidate = strikePaths.find(projectile =>
      projectile.threatensBase && !projectile.claimed &&
      projectile.progress > minProg && projectile.progress < 0.82 &&
      (defense.kind!=='sam' || projectile.profile!=='salvo' || projectile.progress>0.48)
    );
    if (candidate) {
      startStrikeIntercept(defense, candidate);
      // Rising alert after successful launch of interceptor
      strike.alert = Math.min(100, strike.alert + (defense.kind==='sam'?14:8));
    }
  }
  for (let i=strikeInterceptors.length-1;i>=0;i--) {
    const counter = strikeInterceptors[i];
    counter.age += dt;
    const progress = clamp(counter.age/counter.duration,0,1);
    const active = strikePaths.includes(counter.projectile);
    if (active) {
      strikeImpactPoint.copy(counter.origin).lerp(counter.projectile.model.position,progress);
      strikeImpactPoint.y += 21*Math.sin(progress*Math.PI);
      strikeTangent.subVectors(strikeImpactPoint,counter.model.position).normalize();
      counter.model.quaternion.setFromUnitVectors(V(0,0,-1),strikeTangent);
      counter.model.position.copy(strikeImpactPoint);
      if(counter.missile)updateRocketMotor(counter.model,dt);
      else {
        counter.trail-=dt;
        if(counter.trail<=0){
          emit(counter.model.position,2,0,.24);
          counter.trail=.046;
        }
      }
    }
    if (!active || progress===1) {
      disposeStrikeModel(counter.model);
      strikeInterceptors.splice(i,1);
      if (active) finishStrikeProjectile(counter.projectile,true);
    }
  }
}

function spawnStrikePatrol(forcedRole) {
  const id = ++strike.patrolId;
  const roles = ['assault','scout','repair'];
  const role = forcedRole || roles[id % roles.length];
  const side = (id+S.round)%2===0 ? 1 : -1;
  const flank = role==='scout' ? side*1.6 : side;
  const start = V(strike.base.x*.55 + flank*28, 0, strike.base.z+48 + (role==='repair'?-20:0));
  const end = (S.round===1 || !strikeMission?.start) ? V(flank*(52+id%3*11),0,STRIKE_ORIGIN.z-100-id%4*14)
    : strikeMission.start.clone().add(V(flank*(30+id%3*12),0,-55));
  const path = new THREE.CubicBezierCurve3(start, V(flank*95,0,start.z+70), V(end.x+flank*30,0,end.z-55), end);
  const root = makePickup();
  root.name = role==='scout' ? 'Разведка МОГ' : role==='repair' ? 'Ремонтная МОГ' : 'Штурмовая МОГ';
  root.position.copy(start);
  if (role==='repair') root.scale.setScalar(0.92);
  if (role==='scout') root.scale.setScalar(0.85);
  strikeWorld.add(root);
  const hpBase = role==='assault' ? 78 : role==='repair' ? 62 : 48;
  const hp = hpBase + S.round*5;
  const patrol = {id, type:'patrol', role, name: root.name + ' ' + pad(id), root, model:root,
    origin:start.clone().setY(2.2), hp, maxHp:hp, radius:4.1, destroyed:false, path, age:0,
    travel:Math.min(14, 6.5+S.round*.35 + (role==='scout'?1.5:0)), pursuing:false, cooldown:.6,
    fireTimer:0, called:false, repairing:false};
  strikePatrols.push(patrol);
  toast(patrol.name + ' НА МАРШРУТЕ', 3.2);
  AudioFX.burst(.21,.18,490,'tone');
}

function updateStrikePatrols(dt) {
  const alive = strikePatrols.filter(p=>!p.destroyed).length;
  if (strike.patrolBudget>0 && S.waveClock>=strike.patrolAt && alive<3) {
    for (let i=strikePatrols.length-1;i>=0;i--) {
      if (!strikePatrols[i].destroyed) continue;
      disposeStrikeModel(strikePatrols[i].root);
      strikePatrols.splice(i,1);
    }
    spawnStrikePatrol();
    strike.patrolBudget--;
    strike.patrolAt = S.waveClock + Math.max(12, 24-S.round*0.8);
  }
  for (const patrol of strikePatrols) {
    if (patrol.destroyed) continue;
    patrol.age += dt;
    const progress = clamp(patrol.age/patrol.travel,0,1);
    const current = patrol.root.position;
    let focus = S.position;
    let targetDefense = null;
    if (patrol.role==='repair') {
      targetDefense = strike.base.defenses.find(d=>!d.destroyed && (d.hp<d.maxHp*0.7 || d.charges<d.maxCharges) && current.distanceTo(d.origin)<160);
      if (targetDefense) focus = targetDefense.origin;
    } else if (patrol.role==='scout') {
      focus = S.position.clone().add(V((patrol.id%2?1:-1)*40,0,30));
    }
    const ally = strikePatrolFocus(current);
    if (ally && patrol.role!=='repair') focus = ally.origin;
    strikePatrolDirection.subVectors(focus,current).setY(0);
    const distance = strikePatrolDirection.length();
    patrol.pursuing ||= distance<140 || progress===1 || (patrol.role==='repair' && targetDefense);
    if (!patrol.pursuing) {
      patrol.path.getPoint(progress,current);
      patrol.path.getTangent(progress,strikeTangent);
    } else {
      strikeTangent.copy(strikePatrolDirection).normalize();
      const speed = patrol.role==='scout' ? 16+S.round*.5 : patrol.role==='repair' ? 11+S.round*.3 : 13+S.round*.4;
      if (distance > (patrol.role==='repair' && targetDefense ? 18 : 38)) {
        const step = speed * dt;
        const x = current.x + strikeTangent.x*step;
        const z = current.z + strikeTangent.z*step;
        if (!strikeVehicleBlocked(x,current.z)) current.x = x;
        if (!strikeVehicleBlocked(current.x,z)) current.z = z;
      } else if (patrol.role==='repair' && targetDefense && distance<22) {
        patrol.repairing = true;
        if (Math.random()<dt*0.8) {
          targetDefense.hp = Math.min(targetDefense.maxHp, targetDefense.hp + 8);
          if (targetDefense.charges < targetDefense.maxCharges) targetDefense.charges++;
          emit(targetDefense.origin, 3, 0, .3);
        }
      }
    }
    current.y = strikeFloor(current.x,current.z);
    patrol.origin.copy(current).setY(current.y+2.2);
    patrol.root.rotation.y = Math.atan2(-strikeTangent.x,-strikeTangent.z);
    // Scout calls for help when it spots the player
    if (patrol.role==='scout' && !patrol.called && distance<95 && defenseHasLineOfSight(patrol, S.position)) {
      patrol.called = true;
      strike.alert = Math.min(100, strike.alert + 16);
      strike.patrolBudget = Math.min(6, strike.patrolBudget + 1);
      toast(patrol.name + ' ВЫЗВАЛА ПОДКРЕПЛЕНИЕ', 2.8);
    }
    patrol.cooldown -= dt;
    if (patrol.role==='repair' || !patrol.pursuing || distance>130 || patrol.cooldown>0 || !defenseHasLineOfSight(patrol, focus)) continue;
    patrol.cooldown = 1.4 + 0.9/(1+S.round*.2);
    const dmg = patrol.role==='assault' ? 5.4+S.round*.45 : 3.6+S.round*.3;
    fireHostileTracer(patrol.origin.clone().add(V(0,.1,0)), {
      speed:168, damage:dmg, lead:0, spread:.004, life:1.55, length:6.2, source:'patrol', aimPoint:focus
    });
    if (ally) hurtStrikeAlly(ally, 4.2+S.round*.5);
    if (S.clock - S.hitUntil > 2) toast(patrol.name + ' ВЕДЁТ ОГОНЬ', 1.3);
  }
}

function tickStrike(dt) {
  if (strike.mapOpen) return;
  S.clock += dt;
  S.waveClock += dt;
  updateOperationSimulation(dt);
  updateStrikeDrive(dt);
  if (strike.aligning) {
    strike.aim = Math.min(1,strike.aim+dt*(.94+S.upgrades.radar*.19));
    if (strike.aim===1) {
      strike.aligning = false;
      AudioFX.confirm();
    }
  }
  if (strike.reload) {
    strike.reload.left -= dt;
    if (strike.reload.left<=0) {
      strike.inventory[strike.reload.profile] = strikeCapacity(strike.reload.profile);
      strike.reload = null;
      AudioFX.reload();
    }
  }
  updateStrikeLauncher(dt);
  updateStrikePatrols(dt);
  if (S.phase!=='playing') return;
  updateStrikeAir(dt);
  updateStrikeCollapses(dt);
  updateFuelFires(dt);
  updateStrikeChase(dt);
  updateProjectiles(dt);
  if (S.phase!=='playing') return;
  updateStrikeMission(dt);
  if (strikeMission.complete) {
    S.roundEnding += dt;
    if (S.roundEnding>1.7 && !strikeChase.burst && !strikeCollapses.length) {completeWave();return;}
  }
  if (S.clock>S.eventUntil) $('eventBanner').classList.remove('show');
  if (S.clock>S.toastUntil) $('toast').textContent = '';
  strike.refresh += dt;
  if (strike.refresh>.095) {
    strike.refresh = 0;
    updateStrikePanel();
    updateHUD();
  }
}

function pickStrikeScene(event) {
  if (!isStrike() || S.phase!=='playing' || strike.view==='flight' || strikeInMotion() || strike.job) return;
  const {left,top,width,height} = canvas.getBoundingClientRect();
  if (!width || !height) return;
  strikeSceneNdc.set((event.clientX-left)/width*2-1,1-(event.clientY-top)/height*2);
  camera.updateWorldMatrix(true,false);
  strikeSceneRay.setFromCamera(strikeSceneNdc,camera);
  const ray = strikeSceneRay.ray;
  const ground = ray.intersectPlane(strikeGroundPlane,strikeScenePoint);
  let nearest = ground ? ray.origin.distanceTo(ground) : Infinity;
  for (const target of [...strikeAimBoxes,...strikePatrols]) {
    if (target.destroyed) continue;
    const box = target.coverBox||strikeSceneBox.setFromObject(target.root);
    if (!ray.intersectBox(box,strikeSceneHit)) continue;
    const distance = ray.origin.distanceTo(strikeSceneHit);
    if (distance>=nearest) continue;
    nearest = distance;
    strikeScenePoint.copy(strikeSceneHit);
  }
  if (Number.isFinite(nearest)) setStrikeMark(strikeScenePoint);
}

function followStrikeProjectile(projectile) {
  if (strike.view!=='flight') strikeChase.returnView = strike.view;
  strikeChase.projectile = projectile;
  strikeChase.burst = null;
  strike.view = 'flight';
  strike.cameraReady = false;
}

function stopStrikeChase() {
  strikeChase.armed = false;
  strikeChase.projectile = strikeChase.burst = null;
  if (strike.view==='flight') {
    strike.view = strikeChase.returnView;
    strike.cameraReady = false;
  }
}

function toggleStrikeChase() {
  if (!isStrike() || S.phase!=='playing') return;
  if (strikeChase.armed) stopStrikeChase();
  else {
    strikeChase.armed = true;
    if (strikePaths.length) followStrikeProjectile(strikePaths[0]);
  }
  updateStrikePanel();
}

function nextStrikeProjectile() {
  if (strike.view!=='flight' || !strikePaths.length) return;
  const index = strikePaths.indexOf(strikeChase.projectile);
  followStrikeProjectile(strikePaths[(index+1)%strikePaths.length]);
  updateStrikePanel();
}

function showStrikeBurst(projectile, point, kind) {
  if (strike.view!=='flight') return;
  const previous = strikeChase.burst?.kind;
  const priority = {intercept:1,impact:2,destroyed:3,fuel:4};
  const stronger = priority[kind]>priority[previous];
  if (strikeChase.projectile!==projectile && (strikeChase.projectile || !previous || !stronger)) return;
  const heading = V(0,0,-1).applyQuaternion(projectile.model.quaternion).setY(0);
  if (heading.lengthSq()<.001) heading.set(0,0,-1);
  heading.normalize();
  const duration = kind==='intercept'?(strikePaths.length?.68:1.15):kind==='fuel'?3.1:kind==='destroyed'?2.15:1.25;
  strikeChase.projectile = null;
  strikeChase.burst = {point:point.clone(),heading,kind,duration,left:duration};
  strike.cameraReady = false;
}

function updateStrikeChase(dt) {
  if (strikeChase.burst) {
    strikeChase.burst.left -= dt;
    if (strikeChase.burst.left>0) return;
    strikeChase.burst = null;
  }
  if (!strikeChase.armed || strikeChase.projectile) return;
  if (strikePaths.length) followStrikeProjectile(strikePaths[0]);
  else if (strike.view==='flight') {
    strike.view = strikeChase.returnView;
    strike.cameraReady = false;
  }
}

function switchStrikeView() {
  if (!isStrike() || S.phase!=='playing') return;
  if (strike.view==='flight') {
    stopStrikeChase();
    strike.view = 'position';
  } else if (strike.view==='target' && strikePaths.length) {
    strikeChase.armed = true;
    followStrikeProjectile(strikePaths[0]);
  } else strike.view = strike.view==='position'?'target':'position';
  updateStrikePanel();
}

function updateStrikePanel() {
  if (!isStrike() || S.phase!=='playing') return;
  const {mark,aim,aligning,profile,reload,job} = strike;
  const ammo = strike.inventory[profile]||0;
  const targets = strikeLiveTargets();
  const moving = strikeInMotion();
  const selected = mark ? (strikeTargetAt(mark)||(strike.selected?.destroyed?strike.selected:null)) : null;
  strike.selected = selected;
  $('strikeBase').textContent = strike.base.title;
  $('strikeMissionTitle').textContent = strikeMission.title;
  $('strikeMissionStatus').textContent = strikeMissionReadout();
  $('strikeTarget').textContent = selected?.name||(mark?'ТОЧКА НА МЕСТНОСТИ':'ВЫБЕРИТЕ ТОЧКУ');
  $('strikeTargetHp').textContent = selected ? (selected.destroyed?'Уничтожено':`${selected.extra?'Доп. цель · ':''}HP ${Math.ceil(selected.hp)} / ${selected.maxHp}`) :
    (mark?'Метка остаётся на месте':'Коснитесь карты или сцены');
  $('strikeAimFill').style.width = `${(reload?1-reload.left/reload.total:aim)*100}%`;
  const status = job?'ПУСК':moving?'ОСТАНОВИТЕСЬ ДЛЯ НАВЕДЕНИЯ':reload?'ЗАРЯЖАНИЕ':
    aligning?'НАВЕДЕНИЕ':aim===1?'ГОТОВ К ПУСКУ':mark?'МЕТКА УСТАНОВЛЕНА':'ОЖИДАНИЕ МЕТКИ';
  if ($('strikeAimState').textContent!==status) $('strikeAimState').textContent = status;
  $('strikeAmmo').textContent = `${pad(ammo)} / ${pad(strikeCapacity(profile))}`;
  $('strikeStatus').textContent = `В полёте ${strikePaths.length} · Сбито ${strike.intercepted}`;
  $('strikeSpeed').textContent = `${Math.round(Math.hypot(S.velocity.x,S.velocity.z)*3.6)} км/ч`;
  $('strikeArmor').textContent = `Броня ${Math.ceil(S.playerHp)} / ${S.maxPlayerHp}`;
  const defenses = strike.base.defenses.filter(d=>!d.destroyed).length;
  const patrols = strikePatrols.filter(p=>!p.destroyed).length;
  $('strikeHostiles').textContent = `ПВО ${defenses} · МОГ ${patrols}`;
  $('strikeAim').disabled = !mark || moving || aligning || aim===1 || !!job || !!reload;
  $('strikeFire').disabled = !mark || moving || aim<1 || !ammo || !!reload || !!job;
  $('strikeFire').setAttribute('aria-label',`Пуск · ${STRIKE_PROFILES[profile].title}`);
  $('strikeReload').disabled = !!reload || !!job || ammo>=strikeCapacity(profile);
  $('strikePrevious').disabled = $('strikeNext').disabled = !!job || !targets.length;
  $('strikeCamera').textContent = {position:'Машина',target:'База',flight:'К машине'}[strike.view];
  $('strikePanel').dataset.camera = strike.view;
  $('strikeEngine').textContent = `Двиг. ${Math.ceil(strike.engine)}%`;
  $('strikeChase').setAttribute('aria-pressed',String(strikeChase.armed));
  $('strikeChaseNext').classList.toggle('hidden',strike.view!=='flight'||strikePaths.length<=(strikeChase.projectile?1:0));
  const tracked = strikeChase.projectile;
  const state = tracked?`Снаряд ${tracked.number} из ${tracked.total}`:strikeChase.burst?
    {intercept:'Разрыв в воздухе',impact:'Взрыв на земле',destroyed:'Цель разрушена',fuel:'Горит топливо'}[strikeChase.burst.kind]:'При следующем пуске';
  if ($('strikeChaseState').textContent!==state) $('strikeChaseState').textContent = state;
  $('strikeChaseState').classList.toggle('hidden',!strikeChase.armed);
  for (const [key,id] of [['salvo','strikeSalvo'],['ballistic','strikeBallistic']]) {
    const button = $(id);
    button.disabled = moving || !!job || !!reload;
    button.setAttribute('aria-pressed',String(profile===key));
  }
}

function updateStrikeLauncher(dt, snap = false) {
  const target = strike.job?.point||strike.mark;
  const blend = snap?1:1-Math.exp(-dt*12);
  const raised = strike.job?1:THREE.MathUtils.smoothstep(strike.aim,0,1);
  const bearing = target ? Math.atan2(S.position.x-target.x,S.position.z-target.z)-S.yaw : 0;
  const heading = Math.atan2(Math.sin(bearing),Math.cos(bearing))*raised;
  for (const [profile,launcher] of Object.entries(strikeLaunchers)) {
    const {root,pivot,turret,stowed,raised:upright}=launcher;
    root.visible = profile===strike.profile;
    root.position.copy(S.position).setY(S.position.y-STRIKE_ORIGIN.y);
    root.rotation.y = S.yaw;
    root.rotation.z = -strike.steer*clamp(Math.abs(strike.speed)/19,0,1)*.055;
    launcher.recoilLeft=Math.max(0,launcher.recoilLeft-dt);
    if(launcher.recoilLeft>0){
      const t=1-launcher.recoilLeft/.35;
      const bounce=Math.sin(t*Math.PI*2.5)*(1-t)**1.7;
      root.rotation.x=bounce*(profile==='ballistic'?-.062:-.039);
      root.position.y-=Math.max(0,bounce)*.07;
    } else root.rotation.x=0;
    pivot.rotation.x = lerp(pivot.rotation.x,lerp(stowed,upright,raised),blend);
    if (turret) {
      const delta=heading-turret.rotation.y;
      turret.rotation.y += Math.atan2(Math.sin(delta),Math.cos(delta))*blend;
    }
  }
}

function updateStrikeView(dt, time) {
  const target = strike.mark||strike.base.root.position;
  strikePin.visible = !!strike.mark&&S.phase==='playing'&&strike.view!=='flight';
  strikePinMaterial.color.setHex(strike.aim===1?0xd1eca3:0xf3ba72);
  strikePinMaterial.opacity = .76+Math.sin(time*4)*.1;
  const tracked = strikeChase.projectile;
  const burst = strikeChase.burst;
  const portrait = camera.aspect<.75;
  if (strike.view==='flight' && tracked) {
    const size = tracked.profile==='ballistic'?1.42:1;
    strikeCameraForward.set(0,0,-1).applyQuaternion(tracked.model.quaternion);
    strikeCameraOffset.subVectors(tracked.curve.v3,tracked.curve.v0).setY(0);
    strikeCameraRight.crossVectors(strikeCameraOffset,camera.up).normalize();
    if (strikeCameraRight.lengthSq()<.01) strikeCameraRight.set(1,0,0);
    strikeCameraEye.copy(tracked.model.position)
      .addScaledVector(strikeCameraForward,-(portrait?8.6:7.4)*size)
      .addScaledVector(strikeCameraRight,(portrait?2.4:3)*size).addScaledVector(camera.up,2.4*size);
    if (tracked.age<.65) {
      const departing=tracked.departure;
      const mix=1-THREE.MathUtils.smootherstep(tracked.age,.14,.65);
      strikeCameraOffset.copy(departing.port)
        .addScaledVector(departing.forward,-3.0*size)
        .addScaledVector(strikeCameraRight,(portrait?6.8:8.6)*size)
        .addScaledVector(camera.up,2.4*size);
      strikeCameraEye.lerp(strikeCameraOffset,mix);
    }
    strikeCameraEye.y = Math.max(strikeCameraEye.y,strikeFloor(strikeCameraEye.x,strikeCameraEye.z)+1.1);
    strikeCameraLook.copy(tracked.model.position).addScaledVector(strikeCameraForward,1.4*size);
  } else if (strike.view==='flight' && burst) {
    const airborne = burst.kind==='intercept';
    const fuel = burst.kind==='fuel';
    const progress = 1-burst.left/burst.duration;
    strikeCameraLook.copy(burst.point).add(V(0,airborne?0:fuel?8.5:1.3,0));
    strikeCameraEye.copy(burst.point).addScaledVector(burst.heading,-(airborne?17:fuel?40:27)-progress*6);
    strikeCameraRight.crossVectors(burst.heading,camera.up);
    strikeCameraEye.addScaledVector(strikeCameraRight,portrait?5:10);
    strikeCameraEye.y += airborne?5.5:fuel?20:13;
  } else if (strike.view==='target'||strike.view==='flight') {
    strikeCameraLook.copy(target).add(V(0,0,1));
    strikeCameraEye.copy(target).add(V(portrait?0:22,portrait?68:58,portrait?67:51));
  } else {
    strikeCameraOffset.set(portrait?3.5:6.6,Math.max(2.7,(portrait?6.5:5)+strike.orbitHeight),portrait?16:13)
      .applyAxisAngle(camera.up,S.yaw+strike.orbit);
    strikeCameraEye.copy(S.position).add(strikeCameraOffset);
    strikeCameraLook.copy(S.position).add(V(-Math.sin(S.yaw)*9,1.6,-Math.cos(S.yaw)*9));
  }
  const flightView = strike.view==='flight';
  const easing = strike.cameraReady?1-Math.exp(-dt*(flightView&&tracked?46:5.1)):1;
  strike.cameraReady = true;
  camera.position.lerp(strikeCameraEye,easing);
  camera.position.y += Math.sin(time*63)*S.shake*.15;
  camera.near = flightView?.22:.35;
  camera.fov = flightView?(portrait?61:56):60;
  strikeCameraForward.subVectors(strikeCameraLook,camera.position);
  const frame = strikeCameraForward.length()*Math.tan(camera.fov*Math.PI/360);
  strikeCameraRight.crossVectors(strikeCameraForward,camera.up).normalize();
  strikeCameraUp.crossVectors(strikeCameraRight,strikeCameraForward).normalize();
  if (!flightView) {
    strikeCameraLook.addScaledVector(strikeCameraRight,portrait?0:-.23*frame*camera.aspect);
    strikeCameraLook.addScaledVector(strikeCameraUp,(portrait?-.34:-.09)*frame);
  }
  camera.lookAt(strikeCameraLook);
  quadAircraft.visible = planeAircraft.visible = weaponRig.visible = false;
}

function updateStrikeControls() {
  $('strikeConsole').classList.toggle('hidden',!strike.consoleOpen);
  $('strikeConsoleToggle').setAttribute('aria-expanded',String(strike.consoleOpen));
}

function bindStrikeTouch() {
  canvas.addEventListener('pointerdown',event=>{
    if (!isStrike() || S.phase!=='playing' || strike.mapOpen || strike.view==='flight') return;
    const box = canvas.getBoundingClientRect();
    const mode = touch && event.clientX<box.left+box.width*.65?'drive':'look';
    if ((!touch&&event.button!==2) || strikeTouch[mode]) return;
    strikeTouch[mode] = {id:event.pointerId,x:event.clientX,y:event.clientY,
      lastX:event.clientX,lastY:event.clientY,dragged:false};
    if (mode==='drive') {
      const stick = $('strikeStick');
      stick.style.left = `${event.clientX}px`;
      stick.style.top = `${event.clientY}px`;
      $('strikeStickKnob').style.transform = 'translate(0,0)';
      stick.classList.remove('hidden');
    }
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove',event=>{
    const drive = strikeTouch.drive?.id===event.pointerId;
    const pointer = drive?strikeTouch.drive:strikeTouch.look;
    if (pointer?.id!==event.pointerId) return;
    const dx = event.clientX-pointer.x, dy = event.clientY-pointer.y;
    pointer.dragged ||= Math.hypot(dx,dy)>7;
    if (!pointer.dragged) return;
    if (drive) {
      const radius = 49, span = Math.max(radius,Math.hypot(dx,dy));
      strikeTouch.steer = -dx/span;
      const throttle = -dy/span;
      strikeTouch.throttle = Math.abs(throttle)<.12?Math.abs(strikeTouch.steer)*.28:throttle;
      $('strikeStickKnob').style.transform = `translate(${dx/span*radius}px,${dy/span*radius}px)`;
    } else {
      strike.orbit -= (event.clientX-pointer.lastX)*.009;
      strike.orbitHeight = clamp(strike.orbitHeight+(event.clientY-pointer.lastY)*.057,-3,14);
      pointer.lastX = event.clientX;
      pointer.lastY = event.clientY;
    }
  });
  const release = event=>{
    const mode = strikeTouch.drive?.id===event.pointerId?'drive':'look';
    const pointer = strikeTouch[mode];
    if (pointer?.id!==event.pointerId) return;
    if (touch && event.type==='pointerup'&&!pointer.dragged&&
        Math.hypot(event.clientX-pointer.x,event.clientY-pointer.y)<8) pickStrikeScene(event);
    strikeTouch[mode] = null;
    if (mode==='drive') {
      strikeTouch.steer = strikeTouch.throttle = 0;
      $('strikeStick').classList.add('hidden');
    }
  };
  for (const type of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(type,release);
}

function bindStrikeControls() {
  $('strikePreset').addEventListener('change',()=>setStrikePreset($('strikePreset').value));
  $('strikeSalvo').addEventListener('click',()=>setStrikeProfile('salvo'));
  $('strikeBallistic').addEventListener('click',()=>setStrikeProfile('ballistic'));
  $('strikeAim').addEventListener('click',aimStrike);
  $('strikeFire').addEventListener('click',fireStrike);
  $('strikeReload').addEventListener('click',reloadStrike);
  $('strikePrevious').addEventListener('click',()=>cycleStrikeTarget(-1));
  $('strikeNext').addEventListener('click',()=>cycleStrikeTarget(1));
  $('strikeCamera').addEventListener('click',switchStrikeView);
  $('strikeChase').addEventListener('click',toggleStrikeChase);
  $('strikeChaseNext').addEventListener('click',nextStrikeProjectile);
  bindStrikeTouch();
  if (!touch) canvas.addEventListener('click',pickStrikeScene);
  updateStrikeControls();
  $('strikeConsoleToggle').addEventListener('click',()=>{
    strike.consoleOpen = !strike.consoleOpen;
    updateStrikeControls();
  });
}

const strikeCampaign = [
  {kind:'strike',title:'Первый залп'},
  {kind:'escort',title:'Дорога снабжения',weather:'fog',shift:'clear',event:'supply'},
  {kind:'hold',title:'Удержать ретранслятор',time:'dusk',weather:'clear',shift:'rain',event:'repair',duration:31},
  {kind:'survey',title:'Позывные в тумане',weather:'fog',shift:'clear',event:'reinforcement'},
  {kind:'evac',title:'Коридор эвакуации',time:'night',weather:'clear',event:'repair'},
  {kind:'survive',title:'До рассвета',time:'night',weather:'rain',shift:'fog',event:'reinforcement',duration:42},
  {kind:'strike',title:'Внешний периметр',time:'day',weather:'clear',shift:'rain',event:'supply'},
  {kind:'survey',title:'Метки в промзоне',time:'dusk',weather:'rain',shift:'clear',event:'repair'},
  {kind:'escort',title:'Последняя колонна',time:'dusk',weather:'clear',shift:'fog',event:'reinforcement'},
  {kind:'hold',title:'Линия возвращения',time:'night',weather:'rain',shift:'clear',event:'supply',duration:47}
];

const strikeOrders = {
  strike:'Поразите две приоритетные цели.',
  escort:'Сопроводите союзные машины до выхода.',
  hold:'Защитите союзный пост до прибытия смены.',
  survey:'Посетите три точки наблюдения.',
  evac:'Подойдите к точке сбора. Затем проводите машину до выхода.',
  survive:'Продержитесь до выхода из сектора.'
};

let strikeMission = null;
const allyLanePoint = V(), allyLaneDirection = V();

function clearStrikeMission() {
  if (!strikeMission) return;
  for (const root of strikeMission.models) disposeStrikeModel(root);
  strikeMission = null;
}

function missionMarker(point,name) {
  const root = artModel('radar',{depth:3.2});
  root.name = name;
  root.position.copy(point).setY(strikeFloor(point.x,point.z));
  ball(root,.23,0,2.2,0,greenLampMat);
  strikeWorld.add(root);
  strikeMission.models.push(root);
  return root;
}

function missionConvoy(count) {
  const mission = strikeMission;
  const start = mission.route.getPoint(0);
  for (let index=0;index<count;index++) {
    const model = artModel(index===0?'truck':'pickup',{depth:index===0?7:4.6});
    model.name = mission.kind==='evac'?'Эвакуационная машина':`Союзная машина ${pad(index+1)}`;
    model.position.copy(start).add(V(index*6,0,index*6));
    model.position.y = strikeFloor(model.position.x,model.position.z);
    ball(model,.18,0,2.6,0,greenLampMat);
    strikeWorld.add(model);
    mission.models.push(model);
    mission.allies.push({model,origin:model.position.clone().add(V(0,2,0)),hp:100,maxHp:100,index});
  }
}

function startStrikeMission() {
  const plan = strikeCampaign[S.round-1];
  const base = strike.base;
  const lane = base.x<0?56:-56;
  const start = V(lane,0,base.z+155), end = V(lane+23,0,base.z-95);
  const route = new THREE.CatmullRomCurve3([start,V(lane-19,0,base.z+79),V(lane+18,0,base.z+6),end]);
  const mission = strikeMission = {...plan,start,end,route,models:[],allies:[],scans:[],points:[],progress:0,
    left:plan.duration||0,boarding:0,boarded:false,eventDone:false,weatherChanged:false,cache:null,complete:false};
  if (plan.kind==='escort') missionConvoy(2);
  if (plan.kind==='evac') mission.points.push({name:'Точка сбора',point:start,model:missionMarker(start,'Точка сбора')});
  if (plan.kind==='hold') {
    const point = V(lane+13,0,base.z+102);
    const model = missionMarker(point,'Союзный пост');
    mission.allies.push({model,origin:model.position.clone().add(V(0,1.8,0)),hp:126,maxHp:126,index:0});
    mission.points.push({name:'Союзный пост',point,model});
  }
  if (plan.kind==='survey') {
    const sites = [[lane+26,base.z+111],[lane-30,base.z+47],[lane+34,base.z-15]];
    for (const [index,[x,z]] of sites.entries()) {
      const point = V(x,0,z), name = `Наблюдение ${index+1}`;
      const model = missionMarker(point,name);
      const scan = {point,model,name,checked:false,elapsed:0};
      mission.scans.push(scan);
      mission.points.push(scan);
    }
  }
  if (['escort','evac'].includes(plan.kind)) mission.points.push({name:'Выход из сектора',point:end});
  if (plan.kind==='hold'||plan.kind==='survive') strike.patrolBudget += 2;
  applyEnvironment(S.round===1?null:{time:plan.time,weather:plan.weather});
  return S.round===1 ? STRIKE_ORIGIN : start.clone().add(V(-18,0,19));
}

function strikeTargetRevealed(target) {
  if (!strikeMission || strikeMission.kind!=='survey' || target.type==='patrol') return true;
  const found = strikeMission.scans.filter(scan=>scan.checked).length;
  return found>=2 || found===1&&strike.targets.includes(target);
}

function updateStrikeConvoy(mission,dt) {
  const alive = mission.allies.filter(unit=>unit.hp>0);
  if (!alive.length) return false;
  const near = alive.some(unit=>Math.hypot(unit.origin.x-S.position.x,unit.origin.z-S.position.z)<80);
  mission.waiting = !near;
  if (near) mission.progress = Math.min(1,mission.progress+dt/23);
  for (const ally of alive) {
    const progress = Math.max(0,mission.progress-ally.index*.035);
    const point = mission.route.getPoint(progress,allyLanePoint);
    const direction = mission.route.getTangent(progress,allyLaneDirection);
    const offset = 5.4*ally.index;
    ally.model.position.set(point.x-direction.z*offset,0,point.z+direction.x*offset);
    const pos = ally.model.position;
    pos.y = strikeFloor(pos.x,pos.z);
    ally.model.rotation.y = Math.atan2(-direction.x,-direction.z);
    ally.origin.copy(pos).add(V(0,2,0));
  }
  return mission.progress===1;
}

function strikePatrolFocus(position) {
  const allies = strikeMission?.allies;
  if (!allies?.length) return null;
  return allies.find(ally=>ally.hp>0 && position.distanceTo(ally.origin)<111 && ally.origin.distanceTo(position)<S.position.distanceTo(position)+58)||null;
}

function hurtStrikeAlly(ally,damage) {
  ally.hp = Math.max(0,ally.hp-damage);
  emit(ally.origin,5,0,.43);
  if (ally.hp===0) {
    burnStructure(ally);
    ally.model.rotation.z = .15;
    explosion(ally.origin,1.02);
    if (strikeMission.allies.every(unit=>unit.hp===0)) {
      endGame(false,strikeMission.kind==='hold'?'Союзный пост потерян.':'Ни одна союзная машина не дошла до выхода.');
      return;
    }
    toast('ОДНА МАШИНА ПОТЕРЯНА',3);
  }
}

function updateStrikeMissionEvent(mission) {
  if (!mission.weatherChanged && mission.shift && S.waveClock>=13) {
    mission.weatherChanged = true;
    applyEnvironment({time:mission.time,weather:mission.shift});
    const weather = {rain:'ПОДОШЁЛ ДОЖДЬ',fog:'ТУМАН В СЕКТОРЕ',clear:'НЕБО ПРОЯСНИЛОСЬ'}[mission.shift];
    toast(weather,3.5);
  }
  if (!mission.eventDone && mission.event && S.waveClock>=17) {
    mission.eventDone = true;
    if (mission.event==='reinforcement') {
      strike.patrolBudget++;
      strike.patrolAt = Math.min(strike.patrolAt,S.waveClock+1.5);
      toast('К ПРОТИВНИКУ ПОДОШЛО ПОДКРЕПЛЕНИЕ',4.2);
    } else {
      const point = mission.start.clone().add(V(16,0,-71));
      const reserve = missionMarker(point,mission.event==='repair'?'Ремонтная группа':'Полевое снабжение');
      mission.cache = {point,model:reserve,name:reserve.name,used:false};
      toast(`${reserve.name.toUpperCase()} · МЕТКА НА КАРТЕ`,4.2);
    }
  }
  const cache = mission.cache;
  if (!cache || cache.used || Math.hypot(cache.point.x-S.position.x,cache.point.z-S.position.z)>13) return;
  cache.used = true;
  cache.model.visible = false;
  if (mission.event==='repair') {
    strike.engine = 100;
    S.playerHp = Math.min(S.maxPlayerHp,S.playerHp+36);
    toast('ДВИГАТЕЛЬ И БРОНЯ ВОССТАНОВЛЕНЫ',3.4);
  } else {
    for (const profile of Object.keys(STRIKE_PROFILES)) strike.inventory[profile] = strikeCapacity(profile);
    toast('БОЕКОМПЛЕКТ ПОПОЛНЕН',3.4);
  }
  AudioFX.confirm();
}

function updateStrikeMission(dt) {
  const mission = strikeMission;
  if (!mission || mission.complete) return;
  updateStrikeMissionEvent(mission);
  if (mission.kind==='strike') mission.complete = strike.targets.every(target=>target.destroyed);
  if (mission.kind==='escort' || mission.kind==='evac'&&mission.boarded) {
    mission.complete = updateStrikeConvoy(mission,dt);
  } else if (mission.kind==='evac') {
    const near = Math.hypot(S.position.x-mission.start.x,S.position.z-mission.start.z)<18;
    mission.boarding = near?Math.min(2.6,mission.boarding+dt):0;
    if (mission.boarding===2.6) {
      mission.boarded = true;
      mission.points[0].checked = true;
      missionConvoy(1);
      toast('ГРУППА В МАШИНЕ · СОПРОВОЖДАЙТЕ ДО ВЫХОДА',3.9);
    }
  }
  if (mission.kind==='survey') {
    for (const scan of mission.scans) {
      if (scan.checked) continue;
      const near = Math.hypot(S.position.x-scan.point.x,S.position.z-scan.point.z)<17;
      scan.elapsed = near?scan.elapsed+dt:0;
      if (scan.elapsed>=.92) {
        scan.checked = true;
        AudioFX.confirm();
        toast(`${scan.name.toUpperCase()} · ДАННЫЕ ПОЛУЧЕНЫ`,2.9);
      }
    }
    mission.complete = mission.scans.every(scan=>scan.checked);
  }
  if (mission.kind==='hold' || mission.kind==='survive') {
    mission.left = Math.max(0,mission.left-dt);
    mission.complete = mission.left===0;
  }
}

function strikeMissionReadout() {
  const mission = strikeMission;
  if (!mission) return '';
  if (mission.complete) return 'Задача выполнена';
  if (mission.kind==='survey') return `Точек проверено ${mission.scans.filter(scan=>scan.checked).length} / ${mission.scans.length}`;
  if (mission.kind==='survive') return `Продержитесь ещё ${Math.ceil(mission.left)} с`;
  if (mission.kind==='hold') return `Пост ${Math.ceil(mission.allies[0].hp/mission.allies[0].maxHp*100)}% · ${Math.ceil(mission.left)} с`;
  if (mission.kind==='evac' && !mission.boarded) return mission.boarding>0?'Посадка группы…':'Приблизьтесь к точке сбора';
  if (mission.allies.length) {
    const alive = mission.allies.filter(unit=>unit.hp>0).length;
    return mission.waiting?'Колонна ждёт вас':`В пути ${Math.floor(mission.progress*100)}% · Машин ${alive} / ${mission.allies.length}`;
  }
  return `Приоритетных целей ${strike.targets.filter(target=>!target.destroyed).length} / ${strike.targets.length}`;
}

const STRIKE_CRATER_LIMIT = 44;
const strikeCraters = [];
const strikeRuins = new Map();
const strikeFires = [];
const strikeCraterMaterial = new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,
  polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2});
const strikeDebrisGeometry = new THREE.IcosahedronGeometry(1,0);
const strikeScrapMaterial = MAT.steel.clone();
strikeScrapMaterial.color.setHex(0x55544b);
strikeScrapMaterial.side = THREE.DoubleSide;
const strikeFragment = new THREE.Object3D();
const strikeDebrisColor = new THREE.Color();

function strikeVisualRandom(seed) {
  let value = seed>>>0;
  return ()=>{
    value = (Math.imul(value,1664525)+1013904223)>>>0;
    return value/4294967296;
  };
}

function addStrikeCrater(x,z,radius,seed) {
  const random = strikeVisualRandom(seed), segments = 32;
  const shape = [
    [.21,.1,0x34241c],[.45,.16,0x453123],[.64,.36,0x65482e],
    [.79,.81,0x8c6c46],[.89,.48,0x756447],[1,-.04,0x68543d]
  ];
  const positions = [x,strikeFloor(x,z)+.08,z], colors = [], indices = [];
  const rim = Array.from({length:segments},()=>.83+random()*.24);
  strikeDebrisColor.setHex(0x30231c);
  colors.push(strikeDebrisColor.r,strikeDebrisColor.g,strikeDebrisColor.b);
  for (let ring=0;ring<shape.length;ring++) {
    const [distance,raise,tint] = shape[ring];
    for (let side=0;side<segments;side++) {
      const angle = side/segments*TAU;
      const size = distance*radius*rim[side];
      const px = x+Math.cos(angle)*size, pz = z+Math.sin(angle)*size;
      const depth = raise*(.72+radius*.056)*(.75+random()*.55);
      positions.push(px,strikeFloor(px,pz)+depth,pz);
      strikeDebrisColor.setHex(tint).multiplyScalar(.8+random()*.38);
      colors.push(strikeDebrisColor.r,strikeDebrisColor.g,strikeDebrisColor.b);
      const a = 1+ring*segments+side, b = 1+ring*segments+(side+1)%segments;
      if (ring===0) indices.push(0,b,a);
      else indices.push(a-segments,b-segments,a,b-segments,b,a);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const mark = mesh(geometry,strikeCraterMaterial,strikeWorld);
  mark.name = 'Воронка';
  mark.castShadow = false;
  strikeCraters.push({x,z,radius,seed,mark});
}

function removeStrikeCrater(index) {
  const [crater] = strikeCraters.splice(index,1);
  crater.mark.removeFromParent();
  crater.mark.geometry.dispose();
}

function recordStrikeCrater(point,heavy) {
  const radius = heavy?8.7:4.35;
  const touches = crater=>Math.hypot(crater.x-point.x,crater.z-point.z)<(crater.radius+radius)*1.04;
  if (strikeCraters.some(crater=>crater.radius>=radius&&touches(crater))) return;
  for (let i=strikeCraters.length-1;i>=0;i--) {
    if (touches(strikeCraters[i])) removeStrikeCrater(i);
  }
  if (strikeCraters.length>=STRIKE_CRATER_LIMIT) removeStrikeCrater(0);
  addStrikeCrater(point.x,point.z,radius,Math.floor(Math.random()*0x7fffffff));
}

function saveStrikeCraters() {
  return strikeCraters.map(({x,z,radius,seed})=>[x,z,radius,seed]);
}

function loadStrikeCraters(data) {
  if (!Array.isArray(data)) return;
  for (const entry of data.slice(-STRIKE_CRATER_LIMIT)) {
    if (!Array.isArray(entry)||entry.length!==4||!entry.every(Number.isFinite)) continue;
    const [x,z,radius,seed] = entry;
    if (x<STRIKE_MAP.left-5||x>STRIKE_MAP.right+5||z<STRIKE_MAP.far-5||z>STRIKE_MAP.near+5) continue;
    addStrikeCrater(x,z,clamp(radius,3,11),seed);
  }
}

function makeStrikeWall(width,height,random) {
  const contour = new THREE.Shape();
  contour.moveTo(-width/2,0);
  contour.lineTo(width/2,0);
  for (let i=0;i<=8;i++) {
    const summit = i%2===0?.66+random()*.32:.31+random()*.34;
    contour.lineTo(width*(.5-i/8),height*summit);
  }
  contour.closePath();
  return new THREE.ExtrudeGeometry(contour,{depth:Math.min(.65,width*.12),bevelEnabled:false});
}

function makeStrikeRuin(target) {
  if (!['warehouse','hq','fuel'].includes(target.kind)) return null;
  const seed = [...target.id].reduce((value,char)=>Math.imul(value,31)+char.charCodeAt(0),17);
  const random = strikeVisualRandom(seed);
  const box = target.coverBox;
  const {x,z} = box.getCenter(V());
  const {x:width,y:height,z:depth} = box.getSize(V());
  const root = new THREE.Group();
  root.name = `Руины · ${target.name}`;
  root.position.set(x,strikeFloor(x,z)+.055,z);
  strikeWorld.add(root);
  if (target.kind==='fuel') {
    const radius = Math.min(width,depth)*.41;
    const shell = new THREE.CylinderGeometry(radius,radius,height*.48,19,1,true,1.72,Math.PI*1.16);
    const positions = shell.attributes.position;
    for (let i=0;i<positions.count;i++) {
      if (positions.getY(i)>0) positions.setY(i,positions.getY(i)*(.36+.64*Math.abs(Math.sin(i*1.31))));
    }
    shell.computeVertexNormals();
    mesh(shell,strikeScrapMaterial,root,0,height*.24-.02,0).rotation.z = -.095;
    const plate = new THREE.CylinderGeometry(radius*.75,radius*.83,height*.34,12,1,true,0,Math.PI*.65);
    mesh(plate,strikeScrapMaterial,root,width*.22,height*.26,depth*.2).rotation.set(.68,1.04,-.51);
  } else {
    for (const [span,rise,px,pz,yaw] of [
      [width*.65,height*.67,-width*.12,-depth*.42,.028],
      [depth*.66,height*.53,-width*.44,depth*.12,-Math.PI/2-.046],
      [width*.38,height*.38,width*.26,depth*.37,.17]
    ]) {
      const wall = mesh(makeStrikeWall(span,rise,random),MAT.wall,root,px,0,pz);
      wall.rotation.y = yaw;
    }
  }

  const count = touch?20:29;
  const heap = new THREE.InstancedMesh(strikeDebrisGeometry,MAT.concrete,count);
  heap.castShadow = !touch;
  heap.receiveShadow = true;
  root.add(heap);
  for (let i=0;i<count;i++) {
    const size = .3+random()*1.15;
    const px = (random()-.5)*width*1.12, pz = (random()-.5)*depth*1.18;
    strikeFragment.position.set(px,size*.23,pz);
    strikeFragment.scale.set(size*(1+random()),size*(.28+random()*.35),size*(.48+random()));
    strikeFragment.rotation.set(random()*.7,random()*TAU,random()*.58);
    strikeFragment.updateMatrix();
    heap.setMatrixAt(i,strikeFragment.matrix);
    heap.setColorAt(i,strikeDebrisColor.setHex(0x9a826a).multiplyScalar(.43+random()*.55));
  }
  heap.computeBoundingSphere();

  const fallen = new THREE.InstancedMesh(strikeDebrisGeometry,strikeScrapMaterial,5);
  fallen.frustumCulled = false;
  fallen.castShadow = !touch;
  fallen.receiveShadow = true;
  root.add(fallen);
  const sections = Array.from({length:fallen.count},(_,i)=>{
    const angle = (i+random()*.56)/fallen.count*TAU;
    return {
      x:Math.cos(angle)*width*.43,z:Math.sin(angle)*depth*.49,y:height*(.47+random()*.42),
      reach:1.15+random()*.57,fall:.3+random()*.24,
      size:V(width*(.09+random()*.09),.22+random()*.3,depth*(.08+random()*.08))
    };
  });
  const ruin = {root,fallen,sections};
  root.visible = false;
  strikeRuins.set(target,ruin);
  return ruin;
}

function animateStrikeRuin(ruin,t) {
  ruin.root.visible = true;
  for (const [i,part] of ruin.sections.entries()) {
    const distance = lerp(.53,part.reach,t);
    const hop = Math.sin(Math.PI*t)*part.y*.31;
    strikeFragment.position.set(part.x*distance,lerp(part.y,part.fall,t*t)+hop,part.z*distance);
    strikeFragment.rotation.set(.3+t*(i*.42+1.1),i+t*.8,.22-t*.7);
    strikeFragment.scale.copy(part.size);
    strikeFragment.updateMatrix();
    ruin.fallen.setMatrixAt(i,strikeFragment.matrix);
  }
  ruin.fallen.instanceMatrix.needsUpdate = true;
}

function settleStrikeCollapse({target,ruin,tilt}) {
  if (ruin) {
    target.model.visible = false;
    animateStrikeRuin(ruin,1);
  } else {
    burnStructure(target);
    target.model.rotation.z = tilt;
  }
}

function beginStrikeCollapse(target,silent) {
  const ruin = makeStrikeRuin(target);
  const heavy = !!ruin;
  const ground = V(target.origin.x,strikeFloor(target.origin.x,target.origin.z)+.3,target.origin.z);
  const collapse = {target,ruin,ground,tilt:(Math.random()<.5?-1:1)*.22,
    age:0,duration:heavy?1.15:0.78,broken:false,debris:[]};
  if (silent) {
    settleStrikeCollapse(collapse);
    target.fireTimer = .3;
    return;
  }
  // Instant strong feedback
  pulseLight(target.origin,heavy?4200:2600,.18,heavy?8.5:5.2,0xffb070);
  emit(target.origin,heavy?42:22,0,heavy?1.55:1.1);
  emitStrikeDust(ground,heavy?(touch?38:62):(touch?18:28),heavy?1.7:1.05);
  blastRing(ground,heavy?2.4:1.6,.7,0xffaa66,true);
  S.shake = Math.max(S.shake, heavy?0.48:0.32);
  AudioFX.boom(heavy?0.85:0.55);
  // Cheap flying debris (boxes)
  const qf = typeof qualityFactor==='function'?qualityFactor():1; const debrisCount = Math.max(2, Math.round((heavy ? (touch?6:10) : (touch?4:7)) * qf));
  for (let i=0;i<debrisCount;i++) {
    const size = 0.35+Math.random()*0.55;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(size,size*0.7,size*1.1),
      new THREE.MeshStandardMaterial({color:0x6a6258,roughness:0.85})
    );
    mesh.position.copy(target.origin).add(V((Math.random()-0.5)*3,1+Math.random()*2,(Math.random()-0.5)*3));
    mesh.castShadow = false;
    strikeWorld.add(mesh);
    collapse.debris.push({
      mesh,
      vel: V((Math.random()-0.5)*14, 6+Math.random()*9, (Math.random()-0.5)*14),
      rot: V(Math.random()*4, Math.random()*3, Math.random()*4),
      life: 1.8+Math.random()*1.2
    });
  }
  strikeCollapses.push(collapse);
  target.fireTimer = 1.1;
  if (target.fuel) startFuelFire(ground,target);
  else if (Math.random()<0.65) {
    // small lingering fire on non-fuel too
    strikeFires.push({ground:ground.clone(),target,age:0,next:0,plume:false,short:true});
  }
}

function updateStrikeCollapses(dt) {
  for (let i=strikeCollapses.length-1;i>=0;i--) {
    const collapse = strikeCollapses[i];
    collapse.age += dt;
    const t = Math.min(1,collapse.age/collapse.duration);
    const {target,ruin,ground,debris} = collapse;
    // Update flying debris
    if (debris) {
      for (let d=debris.length-1;d>=0;d--) {
        const piece = debris[d];
        piece.life -= dt;
        piece.vel.y -= 18*dt;
        piece.mesh.position.addScaledVector(piece.vel, dt);
        piece.mesh.rotation.x += piece.rot.x*dt;
        piece.mesh.rotation.y += piece.rot.y*dt;
        piece.mesh.rotation.z += piece.rot.z*dt;
        if (piece.mesh.position.y < ground.y+0.2 || piece.life<=0) {
          strikeWorld.remove(piece.mesh);
          piece.mesh.geometry.dispose();
          piece.mesh.material.dispose();
          debris.splice(d,1);
        }
      }
    }
    if (t>=.08) {
      if (!collapse.broken) {
        collapse.broken = true;
        if (ruin) target.model.visible = false;
        else burnStructure(target);
        emitStrikeDust(ground,ruin?(touch?48:70):22,ruin?1.8:1.05);
        emit(ground.clone().add(V(0,1.4,0)),ruin?32:16,1,ruin?1.4:.85);
        AudioFX.burst(.62,ruin?.28:.15,ruin?340:480);
      }
      const progress = (t-.08)/.92;
      if (ruin) animateStrikeRuin(ruin,progress);
      else {
        target.model.rotation.z = collapse.tilt * THREE.MathUtils.smoothstep(progress,0,1);
        target.model.position.y = Math.max(0, target.model.position.y - progress*0.35);
      }
    }
    if (t===1) {
      settleStrikeCollapse(collapse);
      if (debris) for (const piece of debris) {
        if (piece.mesh.parent) strikeWorld.remove(piece.mesh);
        piece.mesh.geometry.dispose();
        piece.mesh.material.dispose();
      }
      strikeCollapses.splice(i,1);
    }
  }
}

function strikeFuelParticle(point,vx,vy,vz,size,duration,flame) {
  const tint=rnd(.82,1.14);
  writeParticle(flame?3:4,point.x,point.y,point.z,vx,vy,vz,size,duration,
    flame?1.18:tint,flame?tint:tint*.98,flame?.91:tint*.94);
}

function startFuelFire(ground,target) {
  const core = ground.clone().add(V(0,2,0));
  strikeFires.push({ground,target,age:0,next:0,plume:false});
  pulseLight(core,8900,.54,18,0xffa553);
  blastRing(ground,3.15,.84,0xff8748,true);
  blastRing(core,2.22,.69,0xffc779);
  emit(core,touch?64:103,0,1.93);
  emitStrikeDust(ground,touch?30:49,1.65);
  AudioFX.boom(.94);
  S.shake = Math.max(S.shake,.51);
  for (let i=0;i<(touch?9:15);i++) {
    strikeFuelParticle(core,rnd(-7,7),rnd(6,13),rnd(-7,7),rnd(3.5,6.2),rnd(.52,1.13),true);
  }
}

function addStrikeFuelPlume(ground) {
  // A rising stem and a broad cap keep the silhouette readable at chase-camera distance.
  const point = V();
  for (let i=0;i<(touch?13:21);i++) {
    const height = rnd(1.9,9.4);
    point.copy(ground).add(V(rnd(-1.55,1.55),height,rnd(-1.55,1.55)));
    strikeFuelParticle(point,rnd(-.7,.7),rnd(2.1,4.8),rnd(-.7,.7),rnd(2.3,4.9),rnd(3.9,6.8),false);
  }
  for (let i=0;i<(touch?22:36);i++) {
    const angle = rnd(0,TAU), edge = Math.sqrt(Math.random()), radius = edge*8.6;
    const x = Math.cos(angle), z = Math.sin(angle);
    point.copy(ground).add(V(x*radius,13+(1-edge)*3.5+rnd(-1.5,1.1),z*radius));
    strikeFuelParticle(point,x*edge*2.3,rnd(1.8,3.9),z*edge*2.3,rnd(5.1,8.2),rnd(4.7,8.3),false);
  }
}

function updateFuelFires(dt) {
  for (let i=strikeFires.length-1;i>=0;i--) {
    const fire = strikeFires[i];
    fire.age += dt;
    const maxAge = fire.short ? 6.5 : 18;
    if (fire.age>maxAge || !fire.target.destroyed) {strikeFires.splice(i,1);continue;}
    if (!fire.plume && fire.age>=.29) {
      fire.plume = true;
      addStrikeFuelPlume(fire.ground);
    }
    fire.next -= dt;
    if (fire.next>0) continue;
    fire.next = fire.age<4?.11:.21;
    const point = fire.ground.clone().add(V(rnd(-3.3,3.3),rnd(.25,1.1),rnd(-3,3)));
    const heat = 1-fire.age/23;
    for (let n=0;n<(touch?2:3);n++) {
      strikeFuelParticle(point,rnd(-1,1),rnd(2.8,7)*heat,rnd(-1,1),rnd(1.3,2.8)*heat,rnd(.36,.84),true);
    }
    strikeFuelParticle(point,rnd(-.7,.7),rnd(1.3,3),rnd(-.7,.7),rnd(3.2,5.8),rnd(2.2,5.5),false);
  }
}

function resetStrikeDamage() {
  for (const [target,ruin] of strikeRuins) {
    target.model.visible = true;
    ruin.root.removeFromParent();
    ruin.root.traverse(part=>{
      if (part.isInstancedMesh) part.dispose();
      if (part.isMesh&&part.geometry!==strikeDebrisGeometry) part.geometry.dispose();
    });
  }
  strikeRuins.clear();
  for (let i=strikeCraters.length-1;i>=0;i--) removeStrikeCrater(i);
  strikeFires.length = 0;
}

const strikeMapCanvas = $('strikeMap');
const strikeMapDialog = $('strikeMapPanel');
const strikeMap = {
  x:0, z:0, zoom:1, wide:false, draft:null, pointers:new Map(), tap:false
};
const strikeMapPixel = new THREE.Vector2();

function strikeMapScale(width, height) {
  const spanX = strikeMap.wide ? STRIKE_MAP.right-STRIKE_MAP.left+40 : 205;
  const spanZ = strikeMap.wide ? STRIKE_MAP.near-STRIKE_MAP.far+45 : 153;
  return Math.min(width/spanX,height/spanZ)*strikeMap.zoom;
}

function strikeMapPosition(point, width, height) {
  const scale = strikeMapScale(width,height);
  return strikeMapPixel.set(width/2+(point.x-strikeMap.x)*scale,height/2+(point.z-strikeMap.z)*scale);
}

function moveStrikeMap(x, z) {
  strikeMap.x = clamp(x,STRIKE_MAP.left,STRIKE_MAP.right);
  strikeMap.z = clamp(z,STRIKE_MAP.far,STRIKE_MAP.near);
}

function frameStrikeMap(wide, center = strike.base.root.position) {
  strikeMap.wide = wide;
  strikeMap.zoom = 1;
  if (wide) moveStrikeMap((STRIKE_MAP.left+STRIKE_MAP.right)/2,(STRIKE_MAP.far+STRIKE_MAP.near)/2);
  else moveStrikeMap(center.x,center.z);
  $('strikeMapScope').textContent = wide?'К базе':'Весь район';
}

function openStrikeMap() {
  if (!isStrike() || S.phase!=='playing' || strike.mapOpen) return false;
  resetTouchControls();
  input.keys.clear();
  strikeMap.draft = strike.mark?.clone()??null;
  frameStrikeMap(false,strike.mark||(strikeMission.kind==='strike'?strike.base.root.position:S.position));
  strikeMapDialog.showModal();
  strike.mapOpen = true;
  if(operation.live)refreshOperationPanel();
  $('strikeMapToggle').setAttribute('aria-expanded','true');
  $('strikeMapBase').textContent = `${strikeMission.title} · ${strikeMissionReadout()}`;
  updateStrikeMap();
  return true;
}

function closeStrikeMap() {
  if (!strike.mapOpen) return false;
  strike.mapOpen = false;
  strikeMap.draft = null;
  strikeMap.pointers.clear();
  strikeMap.tap = false;
  if (strikeMapDialog.open) strikeMapDialog.close();
  $('strikeMapToggle').setAttribute('aria-expanded','false');
  if(operation.live)refreshOperationPanel();
  return true;
}

function drawStrikeMap() {
  const {width,height} = strikeMapCanvas.getBoundingClientRect();
  if (width<1 || height<1) return;
  const density = Math.min(devicePixelRatio||1,2);
  const pixelsWide = Math.max(1,Math.round(width*density));
  const pixelsHigh = Math.max(1,Math.round(height*density));
  if (strikeMapCanvas.width!==pixelsWide) strikeMapCanvas.width = pixelsWide;
  if (strikeMapCanvas.height!==pixelsHigh) strikeMapCanvas.height = pixelsHigh;
  const ctx = strikeMapCanvas.getContext('2d');
  ctx.setTransform(pixelsWide/width,0,0,pixelsHigh/height,0,0);
  ctx.fillStyle = '#101e17';
  ctx.fillRect(0,0,width,height);
  const scale = strikeMapScale(width,height);
  const topLeft = strikeMapPosition({x:STRIKE_MAP.left,z:STRIKE_MAP.far},width,height);
  const left = topLeft.x, top = topLeft.y;
  const east = (STRIKE_MAP.right-STRIKE_MAP.left)*scale;
  const south = (STRIKE_MAP.near-STRIKE_MAP.far)*scale;
  ctx.fillStyle = '#1a2c22';
  ctx.fillRect(left,top,east,south);
  ctx.strokeStyle = '#76927883';
  ctx.lineWidth = 1;
  ctx.strokeRect(left,top,east,south);

  // The grid stays anchored to the fictional scene while the viewport moves.
  const gap = [8,16,32,64,128].find(step=>step*scale>=24)??256;
  ctx.beginPath();
  for (let x=Math.ceil(STRIKE_MAP.left/gap)*gap;x<STRIKE_MAP.right;x+=gap) {
    const px = width/2+(x-strikeMap.x)*scale;
    if (px<0 || px>width) continue;
    ctx.moveTo(px,top);ctx.lineTo(px,top+south);
  }
  for (let z=Math.ceil(STRIKE_MAP.far/gap)*gap;z<STRIKE_MAP.near;z+=gap) {
    const py = height/2+(z-strikeMap.z)*scale;
    if (py<0 || py>height) continue;
    ctx.moveTo(left,py);ctx.lineTo(left+east,py);
  }
  ctx.strokeStyle = '#afc79a28';
  ctx.stroke();
  ctx.font = '10px monospace';
  ctx.fillStyle = '#a2bc9b94';
  for (let col=0;col<6;col++) {
    const px = left+(col+.5)*east/6;
    ctx.fillText('ABCDEF'[col],px,Math.max(13,top+14));
  }
  for (let row=0;row<10;row++) {
    const py = top+(row+.5)*south/10;
    ctx.fillText(String(row+1),Math.max(4,left+5),py);
  }
  if (scale>1) {
    ctx.strokeStyle = '#aa84645e';
    for (const crater of strikeCraters) {
      const {x,y} = strikeMapPosition(crater,width,height);
      ctx.beginPath();ctx.arc(x,y,crater.radius*scale*.83,0,TAU);ctx.stroke();
    }
  }

  ctx.font = '11px sans-serif';
  ctx.textAlign = 'center';
  for (const region of strikeRegions) {
    const p = strikeMapPosition(region,width,height);
    ctx.fillStyle = '#8da394b0';
    ctx.fillText(region.name,p.x,p.y);
  }
  for (const base of strikeBases) {
    const p = strikeMapPosition({x:base.x-63,z:base.z-56},width,height);
    const active = base===strike.base;
    ctx.fillStyle = active?'#bba8741e':'#6a8d6c25';
    ctx.strokeStyle = active?'#dfba797d':'#7494816b';
    ctx.fillRect(p.x,p.y,126*scale,112*scale);
    ctx.strokeRect(p.x,p.y,126*scale,112*scale);
    ctx.fillStyle = active?'#ecd5a3':'#a0b6a5';
    if (scale<1) ctx.fillText(base.title,p.x+63*scale,p.y-8);
  }
  if (['escort','evac'].includes(strikeMission.kind)) {
    ctx.beginPath();
    ctx.setLineDash([5,5]);
    for (const [index,point] of strikeMission.route.getPoints(32).entries()) {
      const p = strikeMapPosition(point,width,height);
      if (index) ctx.lineTo(p.x,p.y);
      else ctx.moveTo(p.x,p.y);
    }
    ctx.strokeStyle = '#b9e69e86';
    ctx.stroke();
    ctx.setLineDash([]);
  }
  const cache = strikeMission.cache;
  const marks=[...strikeMission.points,...(cache&&!cache.used?[cache]:[])];
  const crew=opRunning('mlrs')?crewReadout():null;
  if(crew?.point)marks.push({point:crew.point,name:crew.pointName});
  for (const mark of marks) {
    const p = strikeMapPosition(mark.point,width,height);
    ctx.strokeStyle = mark.checked?'#a1a996':'#bde39c';
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();ctx.arc(p.x,p.y,7,0,TAU);ctx.stroke();
    if (scale>=.72) ctx.fillText(mark.name,p.x,p.y-12);
  }
  for (const ally of strikeMission.allies) {
    const p = strikeMapPosition(ally.origin,width,height);
    ctx.fillStyle = ally.hp>0?'#b4e79c':'#a48073';
    ctx.fillRect(p.x-3.5,p.y-3.5,7,7);
  }
  for (const unit of [...strike.targets,...strike.base.extras,...strike.base.defenses,...strikePatrols].filter(strikeTargetRevealed)) {
    const color = unit.destroyed?'#87756a':unit.extra?'#adcad5':unit.type==='objective'?'#efd194':'#ef937b';
    const center = strikeMapPosition(unit.origin,width,height);
    const x = center.x, y = center.y;
    if (x<-100 || y<-100 || x>width+100 || y>height+100) continue;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    if (unit.type==='objective') {
      const box = unit.coverBox;
      const p = strikeMapPosition({x:box.min.x,z:box.min.z},width,height);
      const sizeX = Math.max(6,(box.max.x-box.min.x)*scale);
      const sizeY = Math.max(6,(box.max.z-box.min.z)*scale);
      ctx.globalAlpha = .27;
      ctx.fillRect(p.x,p.y,sizeX,sizeY);
      ctx.globalAlpha = 1;
      ctx.strokeRect(p.x,p.y,sizeX,sizeY);
      if (scale>=1) {
        ctx.fillStyle = '#101e17e8';
        const label = ctx.measureText(unit.name).width;
        ctx.fillRect(x-label/2-4,p.y-18,label+8,15);
        ctx.fillStyle = color;
        ctx.fillText(unit.name,x,p.y-7);
      }
    } else {
      ctx.beginPath();ctx.moveTo(x,y-6);ctx.lineTo(x+6,y+4);ctx.lineTo(x-6,y+4);ctx.closePath();
      ctx.fill();
    }
  }
  for (const projectile of [...strikePaths,...strikeInterceptors]) {
    const p = strikeMapPosition(projectile.model.position,width,height);
    ctx.fillStyle = STRIKE_PROFILES[projectile.profile]?.color||'#ff7769';
    ctx.beginPath();ctx.arc(p.x,p.y,3,0,TAU);ctx.fill();
  }
  const vehicle = strikeMapPosition(S.position,width,height);
  ctx.save();
  ctx.translate(vehicle.x,vehicle.y);
  ctx.rotate(-S.yaw);
  ctx.fillStyle = '#cde9a2';
  ctx.beginPath();ctx.moveTo(0,-9);ctx.lineTo(6,6);ctx.lineTo(0,3);ctx.lineTo(-6,6);ctx.closePath();
  ctx.fill();
  ctx.restore();

  if (strikeMap.draft) {
    const {x,y} = strikeMapPosition(strikeMap.draft,width,height);
    ctx.lineWidth = 1.65;
    ctx.strokeStyle = '#ffd38f';
    ctx.beginPath();ctx.arc(x,y,9,0,TAU);
    for (const [dx,dy] of [[-1,0],[1,0],[0,-1],[0,1]]) {
      ctx.moveTo(x+dx*4,y+dy*4);ctx.lineTo(x+dx*16,y+dy*16);
    }
    ctx.stroke();
    ctx.fillStyle = '#fff1ce';
    ctx.fillRect(x-1,y-1,2,2);
  }
}

function updateStrikeMap() {
  const point = strikeMap.draft;
  const target = point && strikeTargetAt(point);
  $('strikeMapTarget').textContent = target?.name || (point?'Точка на местности':'Выберите точку на карте');
  $('strikeMapStatus').textContent = strike.job?'Идёт пуск. Вернитесь к сцене.':target
    ? `${target.extra?'Доп. цель · ':''}HP ${Math.ceil(target.hp)} / ${target.maxHp}`
    : point?'Метка готова к установке':touch?'Потяните для сдвига, сведите пальцы для масштаба':'Потяните для сдвига, прокрутите для масштаба';
  $('strikeMapApply').disabled = !point||!!strike.job;
  $('strikeMapZoomIn').disabled = strikeMap.zoom>=8;
  $('strikeMapZoomOut').disabled = strikeMap.zoom<=.72;
  drawStrikeMap();
}

function markStrikeMap(x, z) {
  if (x<STRIKE_MAP.left || x>STRIKE_MAP.right || z<STRIKE_MAP.far || z>STRIKE_MAP.near) return;
  strikeMap.draft = V(x,0,z);
  updateStrikeMap();
}

function zoomStrikeMap(factor, x, y, nextX=x, nextY=y) {
  const {width,height} = strikeMapCanvas.getBoundingClientRect();
  const before = strikeMapScale(width,height);
  if (!before) return;
  const worldX = strikeMap.x+(x-width/2)/before;
  const worldZ = strikeMap.z+(y-height/2)/before;
  strikeMap.zoom = clamp(strikeMap.zoom*factor,.72,8);
  const after = strikeMapScale(width,height);
  moveStrikeMap(worldX-(nextX-width/2)/after,worldZ-(nextY-height/2)/after);
  updateStrikeMap();
}

function strikeMapPointerDown(event) {
  if (!strike.mapOpen || event.button>0) return;
  strikeMap.tap = !strikeMap.pointers.size;
  strikeMap.pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  strikeMapCanvas.setPointerCapture(event.pointerId);
}

function strikeMapPointerMove(event) {
  const old = strikeMap.pointers.get(event.pointerId);
  if (!old) return;
  const next = {x:event.clientX,y:event.clientY};
  if (strikeMap.tap && Math.hypot(next.x-old.x,next.y-old.y)<6) return;
  strikeMap.tap = false;
  strikeMap.pointers.set(event.pointerId,next);
  const box = strikeMapCanvas.getBoundingClientRect();
  const other = [...strikeMap.pointers].find(([id])=>id!==event.pointerId)?.[1];
  if (other) {
    const oldDistance = Math.max(1,Math.hypot(old.x-other.x,old.y-other.y));
    const distance = Math.max(1,Math.hypot(next.x-other.x,next.y-other.y));
    zoomStrikeMap(distance/oldDistance,(old.x+other.x)/2-box.left,(old.y+other.y)/2-box.top,
      (next.x+other.x)/2-box.left,(next.y+other.y)/2-box.top);
  } else {
    const scale = strikeMapScale(box.width,box.height);
    if (!scale) return;
    moveStrikeMap(strikeMap.x-(next.x-old.x)/scale,strikeMap.z-(next.y-old.y)/scale);
    drawStrikeMap();
  }
}

function releaseStrikeMapPointer(event) {
  const old = strikeMap.pointers.get(event.pointerId);
  if (!old) return;
  if (event.type==='pointerup' && strikeMap.tap && Math.hypot(event.clientX-old.x,event.clientY-old.y)<6) {
    const box = strikeMapCanvas.getBoundingClientRect();
    const x = event.clientX-box.left, y = event.clientY-box.top;
    const scale = strikeMapScale(box.width,box.height);
    if (scale && x>=0 && x<=box.width && y>=0 && y<=box.height) {
      markStrikeMap(strikeMap.x+(x-box.width/2)/scale,strikeMap.z+(y-box.height/2)/scale);
    }
  }
  strikeMap.tap = false;
  strikeMap.pointers.delete(event.pointerId);
}

function strikeMapKey(event) {
  if (!strike.mapOpen) return false;
  if (event.code==='Escape' || event.code==='KeyM' && !event.repeat) {
    event.preventDefault();
    closeStrikeMap();
  } else if (event.target===strikeMapCanvas) {
    const {width,height} = strikeMapCanvas.getBoundingClientRect();
    const step = 48/Math.max(.01,strikeMapScale(width,height));
    const offset = {ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[event.code];
    if (offset) {
      event.preventDefault();
      moveStrikeMap(strikeMap.x+offset[0],strikeMap.z+offset[1]);
      drawStrikeMap();
    } else if (event.code==='Enter') {
      event.preventDefault();
      markStrikeMap(strikeMap.x,strikeMap.z);
    }
  }
  return true;
}

function bindStrikeMap() {
  $('strikeMapToggle').addEventListener('click',openStrikeMap);
  $('strikeMapClose').addEventListener('click',closeStrikeMap);
  strikeMapDialog.addEventListener('close',()=>{if(!strikeMapDialog.open)closeStrikeMap();});
  $('strikeMapApply').addEventListener('click',()=>{
    if (!strikeMap.draft || strike.job) return;
    if (setStrikeMark(strikeMap.draft)) closeStrikeMap();
  });
  $('strikeMapScope').addEventListener('click',()=>{
    frameStrikeMap(!strikeMap.wide);
    updateStrikeMap();
  });
  for (const [id,factor] of [['strikeMapZoomIn',1.5],['strikeMapZoomOut',1/1.5]]) {
    $(id).addEventListener('click',()=>{
      const {width,height} = strikeMapCanvas.getBoundingClientRect();
      zoomStrikeMap(factor,width/2,height/2);
    });
  }
  strikeMapCanvas.addEventListener('pointerdown',strikeMapPointerDown);
  strikeMapCanvas.addEventListener('pointermove',strikeMapPointerMove);
  for (const type of ['pointerup','pointercancel','lostpointercapture']) {
    strikeMapCanvas.addEventListener(type,releaseStrikeMapPointer);
  }
  strikeMapCanvas.addEventListener('wheel',event=>{
    event.preventDefault();
    const box = strikeMapCanvas.getBoundingClientRect();
    const factor = clamp(Math.exp(-event.deltaY*(event.deltaMode===0?.0016:.085)),.65,1.55);
    zoomStrikeMap(factor,event.clientX-box.left,event.clientY-box.top);
  },{passive:false});
  window.addEventListener('resize',()=>{if(strike.mapOpen)drawStrikeMap();});
}

// Optional civil-dispatch objectives for the ten air-defence operations.
const districtOps = [
  {title:'Первый рейс',brief:'У вокзала ждут почту. Отправьте дежурный фургон и подтвердите разгрузку.',
    bonusLabel:'Доставить почту на вокзал',careLabel:'Отправить машину в первые 8 с',legs:['mail'],care:'early'},
  {title:'Дежурное питание',brief:'Во время переключения линии подайте резерв на фонари. Электрики ждут у щитовой.',
    bonusLabel:'Подключить щитовую',careLabel:'Питать улицу от резерва 6 с во время перебоя',legs:['relay'],outage:3,care:'reserve'},
  {title:'Последний автобус',brief:'Выпустите автобус и поднимите шлагбаум у остановки. Дождитесь посадки у вокзала.',
    bonusLabel:'Завершить посадку у вокзала',careLabel:'Открыть шлагбаум в течение 4 с после прибытия',legs:['barrier','board'],bus:true,care:'gate'},
  {title:'Тёплый склад',brief:'Фургон развозит одеяла от пакгауза к пункту обогрева. Склад понадобится до конца волны.',
    bonusLabel:'Доставить одеяла к пункту обогрева',careLabel:'Сохранить склад до конца волны',legs:['collect','shelter'],care:'store'},
  {title:'Смена у путей',brief:'Заберите дежурных у западной остановки и завершите высадку у платформы.',
    bonusLabel:'Привезти смену к платформе',careLabel:'Обслужить обе остановки с ожиданием до 5 с',legs:['shift','alight'],bus:true,care:'prompt'},
  {title:'Линия на ремонте',brief:'Электрики проверят две линии. Резерв освещает квартал или ускоряет работу бригады.',
    bonusLabel:'Вернуть питание на обеих линиях',careLabel:'Питать улицу от резерва 6 с во время перебоя',legs:['relay','secondRelay'],outage:2,care:'reserve'},
  {title:'Лекарства к открытию',brief:'Получите контейнер у вокзала и доставьте его в медпункт до завершения волны.',
    bonusLabel:'Доставить контейнер в медпункт',careLabel:'Сохранить не менее 60% прочности электростанции',legs:['mail','clinic'],care:'power'},
  {title:'Три остановки',brief:'В посёлке перекрыт переезд. Откройте его, примите смену и отвезите к платформе.',
    bonusLabel:'Выполнить все три остановки',careLabel:'Открыть шлагбаум в течение 4 с после прибытия',legs:['barrier','shift','alight'],bus:true,outage:7,care:'gate'},
  {title:'Ночная доставка',brief:'При перебое света фургон довезёт тёплые вещи и лекарства в два пункта.',
    bonusLabel:'Доставить оба груза',careLabel:'Питать улицу от резерва 6 с во время перебоя',legs:['collect','shelter','clinic'],outage:4,care:'reserve'},
  {title:'Огни Вокзальной',brief:'Бригада обойдёт обе линии и вернётся на вокзал. Сохраните все четыре объекта до смены.',
    bonusLabel:'Запустить обе линии и вернуться на вокзал',careLabel:'Сохранить все четыре объекта',legs:['relay','secondRelay','return'],outage:3,care:'all'}
];

const districtStops = {
  mail:{x:4,name:'Вокзал',act:'Разгрузить фургон',work:'Разгрузка почты',seconds:1.8},
  relay:{x:50,name:'Восточная щитовая',act:'Подключить линию',work:'Подключение линии',seconds:3.4,power:true},
  secondRelay:{x:-54,name:'Западная щитовая',act:'Вернуть питание',work:'Включение линии',seconds:3.2,power:true},
  barrier:{x:20,name:'Переезд',act:'Поднять шлагбаум',work:'Открытие переезда',seconds:1.25},
  board:{x:2,name:'Вокзальная площадь',act:'Открыть двери',work:'Посадка пассажиров',seconds:2.7},
  collect:{x:-45,name:'Пакгауз',act:'Принять груз',work:'Погрузка тёплых вещей',seconds:2.1},
  shelter:{x:39,name:'Пункт обогрева',act:'Выгрузить одеяла',work:'Передача одеял',seconds:1.9},
  shift:{x:-38,name:'Западная остановка',act:'Принять смену',work:'Посадка смены',seconds:2.3},
  alight:{x:8,name:'Платформа',act:'Открыть двери',work:'Высадка у платформы',seconds:2.4},
  clinic:{x:67,name:'Медпункт',act:'Передать контейнер',work:'Приём лекарств',seconds:2},
  return:{x:0,name:'Вокзальный двор',act:'Сдать смену',work:'Приём бригады',seconds:1.6}
};
let districtRun=null, districtScene=null;
const districtRoutePoint=V(), districtRouteHeading=V();

function startDistrictOperation() {
  resetDistrictOperation();
  if (S.role!=='aa') return;
  if (!districtScene) districtScene=makeDistrictScene();
  const plan=districtOps[S.round-1];
  districtRun={plan,leg:0,stage:'ready',seconds:0,elapsed:0,wait:0,delayed:false,
    repairCount:plan.legs.filter(key=>districtStops[key].power).length,
    quickGate:false,gateLift:0,early:false,traveled:0,route:null,feedCity:false,litSeconds:0,
    serviced:0,sent:false,grid:1,gridSupply:1,light:0};
  const visual=districtScene;
  visual.root.visible=true;
  visual.bus.visible=!!plan.bus;
  visual.van.visible=!plan.bus;
  const vehicle=plan.bus?visual.bus:visual.van;
  vehicle.position.set(2.6,0,-8);
  vehicle.rotation.y=0;
  for (const prop of visual.bus.userData.props) prop.rotation.x=0;
  visual.barrier.position.set(20,0,-131);
  visual.barrier.visible=plan.legs.includes('barrier');
  syncDistrictPower();
  const light=districtRun.gridSupply;
  visual.supply.setScalar(light);
  updateDistrictScene(0);
}

function resetDistrictOperation() {
  districtRun=null;
  if (districtScene) districtScene.root.visible=false;
}

function districtBrownout() {
  const run=districtRun;
  if (!run || S.phase!=='playing'&&S.phase!=='paused') return false;
  return run.plan.outage!==undefined && run.elapsed>=run.plan.outage &&
    run.elapsed<run.plan.outage+16 && (!run.repairCount || run.serviced<run.repairCount);
}

function syncDistrictPower() {
  const run=districtRun;
  if (!run) return;
  const plant=assets[1];
  run.grid=clamp(plant.hp/plant.maxHp,0,1);
  // Each street comprises a separate group of working lamps; damage takes
  // sections dark, and the repair action repowers the same sections.
  run.gridSupply=districtBrownout()?Math.min(.16,run.grid):run.grid;
}

function districtLightFactor() {
  if (!districtRun) return 1;
  const run=districtRun;
  return Math.max(run.gridSupply,run.feedCity?.62:0);
}

function districtDepart() {
  const run=districtRun, stop=districtStops[run.plan.legs[run.leg]];
  const obj=run.plan.bus?districtScene.bus:districtScene.van;
  const pts=[obj.position.clone()];
  if (run.leg===0) {
    pts.push(V(2.6,0,-61),V(2.6,0,-110));
    if (Math.abs(stop.x-2.6)>12) {
      const sign=Math.sign(stop.x-2.6);
      pts.push(V(2.6+3*sign,0,-123),V(2.6+11*sign,0,-125));
    }
  }
  pts.push(V(stop.x,0,-125));
  run.route=new THREE.CatmullRomCurve3(pts,false,'centripetal');
  run.length=Math.max(.1,run.route.getLength());
  run.traveled=run.wait=0;
  run.stage='moving';
}

function districtAction(alternative=false) {
  const run=districtRun;
  if (!run || S.phase!=='playing' || S.role!=='aa') return false;
  if (alternative) {
    run.feedCity=!run.feedCity;
    syncDistrictPower();
    toast(run.feedCity?'Диспетчерская · резерв подан на улицу':'Диспетчерская · резерв у бригады',2.5);
  } else if (run.stage==='ready') {
    run.sent=true;run.early=run.elapsed<=8;
    districtDepart();
    toast(run.plan.bus?'Автобус вышел на линию':'Фургон вышел на линию',2.4);
  } else if (run.stage==='waiting') {
    const key=run.plan.legs[run.leg];
    if (key==='barrier') run.quickGate=run.wait<=4;
    if (run.wait>5) run.delayed=true;
    run.stage='working';run.seconds=0;
    toast(districtStops[key].work,2);
  } else return false;
  AudioFX.confirm();
  return true;
}

function tickDistrictOperation(dt) {
  const run=districtRun;
  if (!run || S.phase!=='playing' || S.role!=='aa') return;
  run.elapsed+=dt;
  syncDistrictPower();
  if (run.feedCity && districtBrownout()) run.litSeconds+=dt;
  if (run.stage==='done'||run.stage==='ready') return;
  const key=run.plan.legs[run.leg], stop=districtStops[key];
  const vehicle=run.plan.bus?districtScene.bus:districtScene.van;
  if (run.stage==='moving') {
    const before=run.traveled;
    const speed=run.plan.bus?14:17;
    run.traveled=Math.min(run.length,run.traveled+dt*speed);
    const t=run.traveled/run.length;
    run.route.getPointAt(t,vehicle.position);vehicle.position.y=terrainHeight(vehicle.position.x,vehicle.position.z)+.13;
    run.route.getTangentAt(t,districtRouteHeading);
    vehicle.rotation.y=Math.atan2(-districtRouteHeading.x,-districtRouteHeading.z);
    if(run.plan.bus) for(const wheel of vehicle.userData.props) wheel.rotation.x-=(run.traveled-before)/.55;
    if(run.traveled>=run.length){
      run.wait=0;run.stage='waiting';
      toast(stop.name+' · '+stop.act,3);
      AudioFX.burst(.16,.19,580,'tone');
    }
    return;
  }
  if (run.stage==='waiting') {run.wait+=dt;return;}
  const rate=stop.power && run.feedCity && run.gridSupply<.55?.49:1;
  run.seconds=Math.min(stop.seconds,run.seconds+dt*rate);
  if(key==='barrier')run.gateLift=run.seconds/stop.seconds;
  if(run.seconds<stop.seconds)return;
  if(stop.power)run.serviced++;
  run.leg++;
  if(run.leg<run.plan.legs.length) {districtDepart();return;}
  run.stage='done';
  toast(run.plan.bus?'Диспетчерская · рейс завершён':'Диспетчерская · заявка выполнена',3.1);
  AudioFX.confirm();
}

function districtReadout() {
  const run=districtRun;
  if (!run) return {line:'',action:'',disabled:true,bonus:false,care:false,progress:0};
  const {plan,leg,stage}=run,done=stage==='done';
  const stop=done?null:districtStops[plan.legs[leg]];
  const routeLabel=plan.legs.length>1?' · '+(leg+1)+'/'+plan.legs.length:'';
  let action='',sub=0,line='Рейс завершён';
  if (stage==='ready') {
    action=plan.bus?'Выпустить автобус':'Отправить фургон';
    line='Водитель на связи · '+stop.name;
  } else if(stage==='moving') {
    sub=.78*run.traveled/run.length;
    line=stop.name+' · ещё '+Math.max(1,Math.ceil((run.length-run.traveled)/(plan.bus?14:17)))+' с'+routeLabel;
  } else if(stage==='waiting') {
    action=stop.act;sub=.78;line=stop.name+' · ждут ответа'+routeLabel;
  } else if(stage==='working') {
    sub=.78+.22*run.seconds/stop.seconds;
    line=stop.work+' · '+Math.floor(100*run.seconds/stop.seconds)+'%';
  }
  if(plan.care==='reserve' && run.litSeconds<6 && run.plan.outage!==undefined &&
     run.elapsed>=run.plan.outage && run.elapsed<run.plan.outage+16)line+=' · фонари '+Math.floor(run.litSeconds)+'/6 с';
  const conditions={early:run.early,reserve:run.litSeconds>=6,gate:run.quickGate,store:!assets[2].destroyed,
    prompt:done&&!run.delayed,power:run.grid>=.60,all:assets.every(a=>!a.destroyed)};
  return {line,action,disabled:!action,altAction:run.feedCity?'Резерв бригаде':'Резерв улице',
    altDisabled:false,bonus:done,care:conditions[plan.care],progress:done?1:(leg+sub)/plan.legs.length};
}

function districtFacade(original,visual) {
  const glass=original.clone();
  glass.emissiveMap=null;
  glass.onBeforeCompile=shader=>{
    shader.uniforms.uStreetCircuits=visual.circuitsUniform;
    shader.uniforms.uStreetTime=visual.darkUniform;
    shader.vertexShader='varying vec3 vDistrictPoint;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vec4 districtPoint=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          districtPoint=instanceMatrix*districtPoint;
        #endif
        vDistrictPoint=(modelMatrix*districtPoint).xyz;`);
    shader.fragmentShader='varying vec3 vDistrictPoint; uniform vec3 uStreetCircuits; uniform float uStreetTime;\n'+shader.fragmentShader
      .replace('#include <emissivemap_fragment>',`
        #include <emissivemap_fragment>
        vec3 room=floor(vDistrictPoint*vec3(.37,.32,.37)+.17);
        float h=fract(sin(dot(room,vec3(13.1,37.7,71.3)))*1275.57);
        float power=vDistrictPoint.x< -32.?uStreetCircuits.x:(vDistrictPoint.x<34.?uStreetCircuits.y:uStreetCircuits.z);
        vec3 light=mix(vec3(1.,.48,.16),vec3(1.,.91,.58),h*h);
        totalEmissiveRadiance=light*(.25+h*.92)*step(.29,h)*uStreetTime*power;`);
  };
  glass.customProgramCacheKey=()=>'district-apartments-v1';
  return glass;
}

function makeDistrictScene() {
  const root=new THREE.Group();root.name='Вокзальный посёлок';root.visible=false;
  const supply=V(1,1,1);
  const visual={root,supply,circuitsUniform:{value:supply},darkUniform:{value:1},lamps:[],
    trafficTime:0,door:0,travelDistance:0};
  const blocks={walkup:[],slab:[]};
  [[-91,-159,19,22],[-62,-161,22,27],[-33,-159,17,15],[34,-161,20,23],[67,-158,18,19],
    [100,-164,22,30],[-80,-191,21,32],[-40,-188,19,27],[8,-188,22,34],[53,-195,22,26],[86,-193,24,37]]
    .forEach(([x,z,width,height],index)=>{
      blocks[index%4===0?'slab':'walkup'].push({x,z,width,height,depth:14+index%3*2,
        yaw:index%2?Math.PI:0,tint:cityTints[index%cityTints.length]});
    });
  const streetMats=new Map();
  function streetFinish(part){
    const material=part.material;
    if(!material.userData.nightWindows && !/glass/i.test(material.name))return part;
    if(!streetMats.has(material)){
      const facade=districtFacade(material,visual);
      if(material.userData.nightWindows){
        facade.emissiveMap=material.emissiveMap;
        facade.emissiveIntensity=1;
        const addGrid=facade.onBeforeCompile;
        facade.onBeforeCompile=shader=>{
          addGrid(shader);
          shader.fragmentShader=shader.fragmentShader.replace('totalEmissiveRadiance=light*(.25+h*.92)*step(.29,h)*uStreetTime*power;',
            'totalEmissiveRadiance *= uStreetTime * power;');
        };
        facade.customProgramCacheKey=()=>'district-baked-windows';
      }
      streetMats.set(material,facade);
    }
    return {geometry:part.geometry,material:streetMats.get(material)};
  }
  for(const [name,placements] of Object.entries(blocks))addArtInstances(root,name,placements,!touch,null,streetFinish);
  const station=artModel('district-station',{width:39});
  station.position.set(1,.04,-148);root.add(station);
  const fix=new THREE.Group();root.add(fix);
  const apron=new THREE.MeshStandardMaterial({map:artTexture('asphalt'),color:0x96938b,roughness:.92});
  const pave=new THREE.MeshStandardMaterial({map:artTexture('concrete'),color:0xb4ada0,roughness:.96});
  function deck(x,z,w,depth,y,material) {
    const geo=new THREE.PlaneGeometry(w,depth);geo.rotateX(-Math.PI/2);
    const uv=geo.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)*w/7,uv.getY(i)*depth/7);
    const platform=mesh(geo,material,fix,x,y,z);platform.castShadow=false;
  }
  deck(0,-126,228,15,.02,apron);
  deck(0,-138.10,229,9.2,.14,pave);
  deck(-62,-115.85,104,5,.14,pave);
  deck(62,-115.85,104,5,.14,pave);
  for(const x of [-104,-84,-64,-44,-24,24,44,64,84,104]){
    const mark=mesh(new THREE.PlaneGeometry(4,.18),MAT.white,fix,x,.047,-126);
    mark.rotation.x=-Math.PI/2;mark.castShadow=false;
  }
  for(const x of [-46,-23,57]) {
    const stop=new THREE.Group();stop.position.set(x,.15,-136);fix.add(stop);
    const wallColor=MAT.dark;
    for(const side of [-1,1]) {
      cyl(stop,.078,.10,2.67,side*2.5,1.34,-.86,MAT.steel,8);
      beam(stop,V(side*2.5,2.4,-.86),V(side*2.5,2.7,1.1),.059,wallColor);
      cyl(stop,.068,.084,2.73,side*2.5,1.37,1.1,MAT.steel,8);
      block(stop,.14,.49,.66,side*1.45,.24,-.22,wallColor,.035);
    }
    block(stop,5.46,.15,2.43,0,2.76,.12,MAT.steel,.07);
    block(stop,4.89,.165,.73,0,.59,-.22,MAT.wood,.06);
    block(stop,4.85,.35,.11,0,.95,-.56,MAT.wood,.036);
    block(stop,1.05,1.18,.11,1.56,1.64,-.84,MAT.sand,.04);
    block(stop,.80,.19,.027,1.56,1.97,-.77,wallColor,.014);
  }
  for(let zone=0;zone<3;zone++){
    const bulb=new THREE.MeshBasicMaterial({color:0xffcf7b});
    const haloMat=new THREE.PointsMaterial({map:glowTexture,color:0xffb561,size:4.4,transparent:true,
      depthWrite:false,blending:THREE.AdditiveBlending});
    const pavementGlow=new THREE.MeshBasicMaterial({map:glowTexture,color:0xffb35d,transparent:true,
      depthWrite:false,blending:THREE.AdditiveBlending});
    visual.lamps.push({bulb,haloMat,pavementGlow});
    const dots=[];
    const street=[[-97,-132],[-73,-132],[-46,-132],[-24,-132],[1,-132],[26,-132],[52,-132],[76,-132],[101,-132],
      [-7.9,-35],[-7.9,-63],[-7.9,-91],[-7.9,-115]];
    for(const [x,z] of street) {
      if((x<-32?0:x<34?1:2)!==zone)continue;
      const sideways=z===-132?0:.96;
      const lampX=x+sideways, lampZ=z+(sideways?0:1.4);
      cyl(fix,.082,.145,6.3,x,3.16,z,MAT.dark,8);
      cyl(fix,.20,.27,.72,x,.38,z,MAT.steel,8);
      beam(fix,V(x,5.89,z),V(lampX,6.58,lampZ),.086,MAT.dark);
      block(fix,.48,.145,.79,lampX,6.54,lampZ,MAT.steel,.06);
      block(fix,.41,.078,.64,lampX,6.455,lampZ,bulb,.045);
      dots.push(lampX,6.42,lampZ);
      const pool=mesh(new THREE.PlaneGeometry(8.8,10.4),pavementGlow,fix,lampX,.204,lampZ+1.0);
      pool.castShadow=pool.receiveShadow=false;pool.rotation.x=-Math.PI/2;
    }
    const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(dots,3));
    const lamps=new THREE.Points(geo,haloMat);lamps.renderOrder=1;root.add(lamps);
  }
  batchStatic(fix);
  visual.bus=artModel('citybus',{depth:8.7});visual.bus.name='Автобус Вокзальной линии';
  visual.van=artModel('truck',{depth:6.5});visual.van.name='Машина дежурной бригады';
  const lampGeo=new THREE.BufferGeometry();
  lampGeo.setAttribute('position',new THREE.Float32BufferAttribute([-.64,2.60,-1.80,.64,2.60,-1.80],3));
  visual.beacon=new THREE.PointsMaterial({size:2.15,map:glowTexture,color:0xffa743,transparent:true,
    depthWrite:false,blending:THREE.AdditiveBlending});
  visual.van.add(new THREE.Points(lampGeo,visual.beacon));
  const checker=new THREE.MeshBasicMaterial({color:0xebbd61});
  for (const side of [-1,1]) {
    const marker=mesh(new THREE.PlaneGeometry(1.91,.23),checker,visual.van,.99*side,1.92,1.6);
    marker.rotation.y=side*Math.PI/2;marker.castShadow=false;
  }
  root.add(visual.bus,visual.van);
  visual.barrier=new THREE.Group();root.add(visual.barrier);
  cyl(visual.barrier,.19,.24,1.59,0,.87,0,MAT.dark,12);
  const arm=new THREE.Group();arm.position.y=1.49;visual.barrier.add(arm);
  block(arm,.17,.17,5.4,0,0,2.45,MAT.white,.04);
  for (let i=0;i<4;i++)block(arm,.184,.184,.51,0,0,.70+i*1.19,MAT.red,.035);
  batchStatic(arm);visual.arm=arm;
  scene.add(root);
  return visual;
}

function updateDistrictScene(dt) {
  const run=districtRun,visual=districtScene;
  if (!run||!visual||!visual.root.visible) return;
  syncDistrictPower();
  visual.darkUniform.value=env.time==='night'?1.8:env.time==='dusk'?1.05:.18;
  for(let i=0;i<3;i++){
    const on=clamp(run.gridSupply*3-i,0,1);
    const target=Math.max(on,run.feedCity?.82:0);
    const old=visual.supply.getComponent(i);
    const level=dt>0?lerp(old,target,1-Math.exp(-dt*(3.8+i*.6))):old;
    visual.supply.setComponent(i,level);
    const lamp=visual.lamps[i],strength=level*visual.darkUniform.value;
    lamp.bulb.color.setRGB(.045+1.8*strength,.048+1.02*strength,.05+.42*strength);
    lamp.pavementGlow.opacity=strength*(env.weather==='rain'?.29:.17);
    lamp.haloMat.opacity=clamp(strength*.72,0,1);
  }
  const open=run.plan.bus && run.stage==='working' && run.plan.legs[run.leg]!=='barrier';
  visual.door=lerp(visual.door,open?1:0,1-Math.exp(-dt*5.1));
  const doors=visual.bus.userData.slots;
  doors.fold0.rotation.y=visual.door*1.15;doors.fold1.rotation.y=-visual.door*1.15;
  visual.arm.rotation.x=-run.gateLift*1.38;
  visual.beacon.opacity=run.sent&&run.stage!=='done'?.18+.76*Math.max(0,Math.cos(run.elapsed*7.4))**4:.11;
}

// Each service run has two stops. The truck carries one principal load and one
// portable kit. The first stop and the allocation are separate player choices.
const crewSites = ['Медпункт','Вокзал','Убежище','Причал','Пункт связи','Депо','Общежитие','Школа',
  'Переправа','Пекарня','Мастерская','Больница','Насосная','Столовая','Приют','Дом культуры'];
const crewLoads = {
  power:{name:'генератор',small:'батарея',on:'Есть питание',idle:'Дежурный свет'},
  water:{name:'цистерна',small:'канистры',on:'Вода подана',idle:'Выдача воды'},
  medical:{name:'медицинский модуль',small:'аптечки',on:'Помощь развёрнута',idle:'Аптечки выданы'},
  heat:{name:'обогреватель',small:'термоодеяла',on:'Обогрев включён',idle:'Одеяла выданы'}
};
const crewOps = [
  ['power',0,1,0,15,'Первые отключения оставили без света два пункта.'],
  ['water',9,2,1,13,'В дорогу вышла цистерна с питьевой водой.'],
  ['power',6,4,0,13,'Жилой корпус просит питание на вечер.'],
  ['medical',3,0,1,14,'На двух берегах ждут полевую аптеку.'],
  ['heat',1,14,1,13,'У мест сбора разворачивают тёплые помещения.'],
  ['heat',7,10,0,12,'Холодный фронт застал ночную смену в пути.'],
  ['water',12,13,1,12,'К открытию столовой нужно привезти воду.'],
  ['power',10,5,1,13,'После дождя два пункта остались без сети.'],
  ['medical',8,11,1,12,'Паром и больница встречают последнюю колонну.'],
  ['heat',15,1,0,12,'В Доме культуры собираются семьи с последнего рейса.']
].map(([load,a,b,priority,window,story],index)=>{
  const orders=strikeCampaign[index], addresses=[crewSites[a],crewSites[b]];
  const prioritySite=addresses[priority], cargo=crewLoads[load];
  return {title:orders.title,brief:strikeOrders[orders.kind]+' '+story,
    bonusLabel:'Доставить оба комплекта',careLabel:`${prioritySite} · ${cargo.name} за ${window} с от выезда`,
    load,addresses,signs:[a,b],priority,window};
});

let crewTrip=null;
let crewScene=null;
const crewRoadPoint=V(),crewRoadForward=V();

function makeCrewPavilion(parent,signMaterial) {
  const group=new THREE.Group();
  const station=artModel('relief-station');
  group.add(station);
  const sign=mesh(new THREE.PlaneGeometry(4.1,.96),signMaterial,group,0,3.15,1.68);
  sign.castShadow=false;
  const ledMaterial=new THREE.MeshBasicMaterial({color:0x725230,toneMapped:false});
  const led=mesh(new THREE.PlaneGeometry(3.3,.12),ledMaterial,group,0,2.61,1.69);
  led.castShadow=false;
  const lamp=ball(group,.12,2.23,3.22,1.54,ledMaterial);
  lamp.castShadow=false;
  const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTexture,color:0xffc478,
    transparent:true,opacity:.22,blending:THREE.AdditiveBlending,depthWrite:false}));
  glow.position.copy(lamp.position);glow.scale.setScalar(2.35);
  group.add(glow);parent.add(group);
  return {group,sign,ledMaterial,glow,shutter:station.userData.slots.shutter,state:'waiting',fade:0,point:V()};
}

function setCrewSign(sign,index) {
  // The physical signs share one WebP atlas in both the online and offline game.
  const cols=2,rows=8,x=index%cols,y=Math.floor(index/cols);
  const u0=(x+.006)/cols, u1=(x+.994)/cols;
  const v0=1-(y+.994)/rows, v1=1-(y+.006)/rows;
  const uv=sign.geometry.attributes.uv;
  uv.setXY(0,u0,v1);uv.setXY(1,u1,v1);uv.setXY(2,u0,v0);uv.setXY(3,u1,v0);
  uv.needsUpdate=true;
}

function makeCrewScene() {
  const root=new THREE.Group();
  root.name='Гражданская служба доставки';
  const signMaterial=new THREE.MeshStandardMaterial({map:artTexture('crew-signs'),roughness:.82});
  const posts=[makeCrewPavilion(root,signMaterial),makeCrewPavilion(root,signMaterial)];
  const van=artModel('truck',{depth:6.7});
  van.name='Аварийно-сервисная машина';
  van.userData.slots.cargo.visible=false;
  const beacon=ball(van,.13,0,2.51,-2.06,lampMat,2.0,.58,.78);
  beacon.castShadow=false;
  const large=artModel('relief-loads'),small=artModel('relief-loads');
  root.add(van);strikeWorld.add(root);
  return {root,posts,van,beacon,large,small};
}

function placeCrewLoad(model,slot,van,z) {
  for (const [name,pivot] of Object.entries(model.userData.slots)) pivot.visible=name===slot;
  van.add(model);
  model.position.set(0,1.34,z);
  model.rotation.set(0,0,0);
  model.visible=true;
}

function initialiseCrewStreet(trip) {
  const stage=crewScene, x=S.position.x,z=S.position.z;
  const parked=V(x-5,0,z-14);
  parked.y=strikeFloor(parked.x,parked.z);
  stage.van.position.copy(parked);
  stage.van.rotation.set(0,0,0);
  for (const [index,post] of stage.posts.entries()) {
    const side=index===0?-1:1;
    const distance=22+((S.round+index)%3)*3;
    post.point.set(x+side*distance,0,z-35-((S.round*3+index*5)%11));
    post.point.y=strikeFloor(post.point.x,post.point.z);
    post.group.position.copy(post.point).add(V(side*4.5,0,-4.2));
    post.group.position.y=strikeFloor(post.group.position.x,post.group.position.z);
    post.group.rotation.y=-side*.28;
    post.state='waiting';post.fade=0;post.shutter.position.y=0;post.shutter.scale.y=1;
    post.ledMaterial.color.setHex(0x725230);post.glow.material.color.setHex(0xf2b75b);
    post.glow.material.opacity=.27;
    post.group.name=trip.op.addresses[index];
    setCrewSign(post.sign,trip.op.signs[index]);
  }
  placeCrewLoad(stage.large,trip.op.load,stage.van,.21);
  placeCrewLoad(stage.small,'reserve',stage.van,2.03);
  stage.root.visible=true;
  stage.root.updateWorldMatrix(true,true);
}

function startCrewOperation() {
  resetCrewOperation();
  const op=crewOps[S.round-1];
  if (!op || !strikeMission) return;
  if (!crewScene) crewScene=makeCrewScene();
  crewTrip={op,phase:'dispatch',clock:0,age:0,first:-1,stop:-1,delivered:0,
    firstLarge:false,onTime:false,route:null,duration:0,transfer:null};
  initialiseCrewStreet(crewTrip);
}

function resetCrewOperation() {
  if (crewScene) crewScene.root.visible=false;
  crewTrip=null;
}

function beginCrewDrive(trip,index) {
  trip.stop=index;trip.age=0;trip.phase='driving';
  const start=crewScene.van.position.clone(),end=crewScene.posts[index].point;
  const bend=start.clone().lerp(end,.48);
  bend.z+=trip.delivered===0?-2.8:7.2;
  trip.route=new THREE.QuadraticBezierCurve3(start,bend,end.clone());
  // The two authored legs stay short enough to see decisions during a salvo.
  trip.duration=trip.delivered===0?2.85+index*.48:3.75;
}

function crewAction(alternate=false) {
  const trip=crewTrip;
  if (!trip || S.phase!=='playing' || strike.mapOpen) return false;
  if (trip.phase==='dispatch') {
    trip.first=alternate?1:0;
    beginCrewDrive(trip,trip.first);
    AudioFX.confirm();
    return true;
  }
  if (trip.phase==='allocate') {
    trip.firstLarge=!alternate;
    beginCrewUnload(trip,trip.firstLarge);
    AudioFX.confirm();
    return true;
  }
  return false;
}

function beginCrewUnload(trip,large) {
  const stage=crewScene,post=stage.posts[trip.stop];
  const load=large?stage.large:stage.small;
  stage.root.attach(load);
  const socket=V(1.65,.12,2.18);
  post.group.localToWorld(socket);
  stage.root.worldToLocal(socket);
  trip.transfer={load,large,from:load.position.clone(),to:socket,turn:load.rotation.y,
    heading:post.group.rotation.y,onTime:large && trip.stop===trip.op.priority && trip.clock<=trip.op.window};
  trip.age=0;trip.duration=.85;trip.phase='unloading';
  // Record the dispatcher's decision when unloading starts; the lifting
  // animation itself must not cost a deadline that the player just met.
}

function finishCrewDelivery(trip) {
  fieldCue('cargo-latch',.56);
  const post=crewScene.posts[trip.stop],large=trip.transfer.large;
  if (trip.transfer.onTime) trip.onTime=true;
  post.state=large?'full':'reserve';
  post.ledMaterial.color.setHex(large?0xffe3a2:0x7ec6b0);
  post.glow.material.color.setHex(large?0xffd693:0x86dacf);
  trip.transfer=null;trip.delivered++;
  if (trip.delivered===1) beginCrewDrive(trip,1-trip.first);
  else {trip.phase='done';AudioFX.confirm();}
}

function tickCrewOperation(dt) {
  const trip=crewTrip;
  if (!trip || !(dt>0) || S.phase!=='playing' || strike.mapOpen) return;
  if (trip.phase!=='dispatch' && trip.phase!=='done') trip.clock+=dt;
  trip.age+=dt;
  const stage=crewScene;
  for (const post of stage.posts) {
    const opened=post.state==='full'?1:post.state==='reserve'?.66:0;
    post.fade=lerp(post.fade,opened,1-Math.exp(-dt*4.4));
    post.shutter.scale.y=1-.85*post.fade;
    post.shutter.position.y=2.47*(1-post.shutter.scale.y);
    post.glow.material.opacity=opened ? .23+.44*post.fade : .13+.16*(.5+.5*Math.sin(trip.age*3.5));
  }
  stage.beacon.visible=trip.phase!=='done' && Math.sin(trip.age*13)>.0;
  if (trip.phase==='driving') {
    const u=clamp(trip.age/trip.duration,0,1);
    // A gentle start and brake make the change of stop visible from the vehicle camera.
    const progress=u*u*(3-2*u);
    trip.route.getPoint(progress,crewRoadPoint);
    trip.route.getTangent(progress,crewRoadForward);
    stage.van.position.copy(crewRoadPoint);
    stage.van.position.y=strikeFloor(crewRoadPoint.x,crewRoadPoint.z);
    stage.van.rotation.y=Math.atan2(-crewRoadForward.x,-crewRoadForward.z);
    if (u===1) {
      if (trip.delivered) beginCrewUnload(trip,!trip.firstLarge);
      else {trip.phase='allocate';trip.age=0;AudioFX.confirm();}
    }
  } else if (trip.phase==='unloading') {
    const lift=trip.transfer,u=clamp(trip.age/trip.duration,0,1);
    const travel=u*u*(3-2*u);
    lift.load.position.lerpVectors(lift.from,lift.to,travel);
    lift.load.position.y+=Math.sin(u*Math.PI)*1.15;
    lift.load.rotation.y=lerp(lift.turn,lift.heading,travel);
    if (u===1) finishCrewDelivery(trip);
  }
}

function crewReadout() {
  const trip=crewTrip;
  if (!trip) return {line:'',action:'',disabled:true,bonus:false,care:false,progress:0};
  const {op,phase,stop,delivered}=trip, cargo=crewLoads[op.load];
  const fraction=trip.duration?Math.min(1,trip.age/trip.duration):0;
  let progress=0;
  if (phase==='driving') progress=delivered?.46+.38*fraction:.04+.28*fraction;
  if (phase==='allocate') progress=.32;
  if (phase==='unloading') progress=delivered?.84+.16*fraction:.32+.14*fraction;
  if (phase==='done') progress=1;
  const result={line:'',action:'',altAction:'',disabled:true,altDisabled:true,
    bonus:delivered===2,care:trip.onTime,progress};
  const priority=op.addresses[op.priority];
  if (phase==='dispatch') {
    result.line=`${priority} просит основной груз. Выберите первый адрес.`;
    result.action=op.addresses[0];result.altAction=op.addresses[1];
    result.disabled=result.altDisabled=false;
  } else if (phase==='done') {
    const full=trip.firstLarge?trip.first:1-trip.first;
    result.line=`${op.addresses[full]} · ${cargo.on}. ${op.addresses[1-full]} · ${cargo.idle}.`;
  } else {
    const site=op.addresses[stop],other=op.addresses[1-stop];
    result.point=crewScene.posts[stop].point;
    result.pointName=site;
    if (phase==='allocate') {
      const remaining=Math.max(0,Math.ceil(op.window-trip.clock));
      result.line=remaining?`${cargo.name[0].toUpperCase()+cargo.name.slice(1)} нужен здесь или дальше? Запрос от «${priority}» · ${remaining} с.`:
        `Срок заявки прошёл. Выберите адрес для основного груза.`;
      result.action=site;result.altAction=other;
      result.disabled=result.altDisabled=false;
    } else if (phase==='driving') {
      result.line=`Бригада в пути · ${site} · ${Math.ceil(Math.max(0,trip.duration-trip.age))} с`;
    } else result.line=`${site} · разгрузка, ${trip.transfer.large?cargo.name:cargo.small}`;
  }
  return result;
}

// Civil quadrotor sorties. Positions are local game coordinates in the playable district.
const quadFieldSites = {
  yard:    {name:'Площадка мастерской',kind:'base',x:-96,z:-270},
  east:    {name:'Восточная площадка',kind:'base',x:99,z:-275},
  south:   {name:'Южная площадка',kind:'base',x:78,z:-496},
  orchard: {name:'Садовая площадка',kind:'base',x:-93,z:-494},
  hangar:  {name:'Ремонтный навес',kind:'shed',x:-65,z:-304},
  depot:   {name:'Полевой навес',kind:'shed',x:105,z:-472},
  clinic:  {name:'Амбулатория',kind:'clinic',x:49,z:-287},
  store:   {name:'Склад экспедиции',kind:'store',x:-17,z:-279},
  lab:     {name:'Мобильная лаборатория',kind:'store',x:26,z:-481},
  mobile:  {name:'Медмашина с маяком',kind:'van',x:16,z:-300},
  mast:    {name:'Прибор на мачте',kind:'mast',x:-104,z:-396},
  weather: {name:'Метеостанция',kind:'mast',x:109,z:-377},
  garden:  {name:'Датчик оранжереи',kind:'mast',x:-63,z:-478},
  g1:      {name:'Створ над лугом',kind:'gate',x:2,y:16,z:-286},
  g2:      {name:'Створ у вышки',kind:'gate',x:-46,y:26,z:-317},
  g3:      {name:'Западный створ',kind:'gate',x:-94,y:20,z:-358},
  g4:      {name:'Южный створ',kind:'gate',x:-87,y:15,z:-458},
  g5:      {name:'Створ у насыпи',kind:'gate',x:99,y:25,z:-419},
  g6:      {name:'Высокий створ',kind:'gate',x:66,y:33,z:-343}
};
const quadCareRules = {
  intact:'Сохранить первый аппарат',
  gentle:'Все передачи груза на скорости до 4 м/с',
  center:'Пройти все створы через внутренний просвет',
  steady:'Сделать все записи с первого захода'
};
const quadCargoNames = {drone:'Осмотровый дрон',medicine:'Термоконтейнер',sensor:'Датчик',sample:'Проба воды'};
function quadPlan(title,brief,home,limit,rule,steps) {
  return {title,brief,home,limit,rule,bonusLabel:'Закончить за '+limit+' с',careLabel:quadCareRules[rule],
    steps:[...steps,['land',home]].map(([kind,site,cargo])=>({kind,site,cargo}))};
}
const quadOps = [
  quadPlan('Под крышей','Заберите неисправный дрон из открытого навеса и верните его в мастерскую.',
    'yard',62,'intact',[['pick','hangar','drone'],['drop','yard','drone']]),
  quadPlan('Холодовая цепь','Подцепите термоконтейнер на складе и передайте его в амбулаторию.',
    'east',75,'gentle',[['pick','store','medicine'],['drop','clinic','medicine']]),
  quadPlan('Три створа','Пройдите три подвесных створа и запишите показания прибора.',
    'east',85,'center',[['gate','g1'],['gate','g2'],['gate','g3'],['scan','mast']]),
  quadPlan('После грозы','Сверьте показания двух станций и доставьте датчик на замену.',
    'orchard',88,'steady',[['scan','garden'],['scan','mast'],['pick','hangar','sensor'],['drop','lab','sensor']]),
  quadPlan('Маяк на колёсах','Передайте контейнер медмашине в рейсе, затем вернитесь на площадку.',
    'yard',72,'gentle',[['pick','clinic','medicine'],['drop','mobile','medicine']]),
  quadPlan('Верхняя отметка','Пройдите два створа на разных высотах и снимите показания метеостанции.',
    'south',84,'center',[['gate','g5'],['gate','g6'],['scan','weather']]),
  quadPlan('Обратная почта','Доставьте пробу в лабораторию. Заберите там новый прибор для амбулатории.',
    'south',99,'gentle',[['pick','depot','sample'],['drop','lab','sample'],['pick','lab','sensor'],['drop','clinic','sensor']]),
  quadPlan('Последняя запись','Проверьте оба датчика и заберите осмотровый дрон под полевым навесом.',
    'orchard',112,'steady',[['scan','garden'],['scan','weather'],['pick','depot','drone'],['drop','orchard','drone']]),
  quadPlan('Хрупкий груз','Подцепите регистратор, пройдите два створа с грузом и передайте его лаборантам.',
    'yard',93,'center',[['pick','hangar','sensor'],['gate','g3'],['gate','g4'],['drop','lab','sensor']]),
  quadPlan('Закрытие смены','Верните потерянный аппарат техникам и доставьте последний контейнер медмашине.',
    'east',142,'intact',[['scan','weather'],['pick','depot','drone'],['gate','g5'],['drop','hangar','drone'],
      ['pick','clinic','medicine'],['drop','mobile','medicine']])
];

let quadField = null;
let quadSurfaceMaterials = null;
function quadFieldMaterials() {
  if(quadSurfaceMaterials) return quadSurfaceMaterials;
  function paint(color,map,metalness=.22) {
    return new THREE.MeshStandardMaterial({color,map:artTexture(map),roughness:.68,metalness});
  }
  const roof = paint(0x77979a,'metal',.48);
  roof.side = THREE.DoubleSide;
  quadSurfaceMaterials = {
    base:paint(0xffffff,'field-decks',.22), roof,
    teal:paint(0x407e80,'paint'),orange:paint(0xe7a444,'paint'),canvas:paint(0xb1a991,'canvas',.04),
    light:new THREE.MeshBasicMaterial({color:0xffc665,toneMapped:false}),
    ready:new THREE.MeshBasicMaterial({color:0x84ecce,toneMapped:false})
  };
  return quadSurfaceMaterials;
}
function quadDeck(parent,r,tile,materials) {
  cyl(parent,r,r+.13,.33,0,.165,0,MAT.concrete,40);
  const face = new THREE.CircleGeometry(r-.05,48);
  const uv = face.getAttribute('uv');
  for(let i=0;i<uv.count;i++) {
    const u=.014+uv.getX(i)*.972,v=.014+uv.getY(i)*.972;
    uv.setXY(i,(tile%2+u)/2,((tile<2?1:0)+v)/2);
  }
  const mark=mesh(face,materials.base,parent,0,.354,0);
  mark.rotation.x=-Math.PI/2;
  mark.castShadow=false;
  for(const angle of [.25,.75,1.25,1.75]){
    const x=Math.cos(angle*Math.PI)*(r-.45),z=Math.sin(angle*Math.PI)*(r-.45);
    cyl(parent,.20,.25,.19,x,.405,z,MAT.black,10);
    cyl(parent,.14,.17,.054,x,.526,z,materials.ready,10);
  }
}
function quadShelter(parent,m) {
  const points=[],uv=[],indices=[],ribCount=16;
  for(let i=0;i<=ribCount;i++){
    const t=i/ribCount*Math.PI,x=Math.cos(t)*6.6,y=7.15+Math.sin(t)*1.85;
    points.push(x,y,-6.35,x,y,6.35);uv.push(i/ribCount*2,0,i/ribCount*2,2);
    if(i){const j=i*2-2;indices.push(j,j+1,j+2,j+1,j+3,j+2);}
  }
  const roof=new THREE.BufferGeometry();
  roof.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  roof.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  roof.setIndex(indices);roof.computeVertexNormals();
  mesh(roof,m.roof,parent);
  for(const x of [-6.1,6.1]) for(const z of [-5.8,0,5.8]){
    beam(parent,V(x,.18,z),V(x,7.28,z),.135,MAT.steel);
    cyl(parent,.17,.17,.46,x,1.38,z,m.orange,10);
    beam(parent,V(x,5.9,z),V(x-Math.sign(x)*1.4,7.45,z),.085,m.teal);
  }
  for(const z of [-5.8,0,5.8]){
    for(let i=0;i<8;i++){
      const a=i*Math.PI/8,b=(i+1)*Math.PI/8;
      beam(parent,V(6.5*Math.cos(a),7.08+1.84*Math.sin(a),z),
        V(6.5*Math.cos(b),7.08+1.84*Math.sin(b),z),.081,m.teal);
    }
  }
  block(parent,4.1,.20,2.2,0,1.0,0,m.canvas,.13);
  for(const x of [-1.58,1.58]) for(const z of [-.76,.76]) beam(parent,V(x,.28,z),V(x,1,z),.085,MAT.steel);
}
function quadFieldCart(parent,m) {
  const van=artModel('truck',{depth:6.1});
  van.position.z=-1.48;parent.add(van);
  block(parent,1.25,.13,.38,0,2.38,-3.12,m.ready,.1);
  beam(parent,V(0,.57,.95),V(0,.70,3.30),.10,MAT.steel);
  block(parent,2.58,.25,2.9,0,.91,3.68,m.teal,.12);
  for(const s of [-1,1]){
    const wheel=cyl(parent,.46,.46,.22,s*1.14,.49,3.84,MAT.rubber,18);wheel.rotation.z=Math.PI/2;
    const hub=cyl(parent,.18,.18,.23,s*1.17,.49,3.84,MAT.steel,14);hub.rotation.z=Math.PI/2;
    beam(parent,V(s*1.23,1.08,2.54),V(s*1.23,1.08,4.92),.075,m.orange);
  }
}
function quadFieldMast(parent,m) {
  const tower=V(-2.1,0,-2.3);
  cyl(parent,.72,.9,.42,tower.x,.52,tower.z,MAT.concrete,22);
  cyl(parent,.13,.30,9.7,tower.x,5.2,tower.z,MAT.steel,16);
  for (const s of [-1,1]){
    beam(parent,V(tower.x,s===1?6.2:5.65,tower.z),V(tower.x+s*1.32,6.7,tower.z),.068,MAT.steel);
    cyl(parent,.30,.30,.44,tower.x+s*1.18,6.78,tower.z,m.teal,14);
  }
  const vane=new THREE.Group();vane.position.set(tower.x,10.17,tower.z);parent.add(vane);
  for(let i=0;i<3;i++){
    const a=i*TAU/3,x=1.18*Math.cos(a),z=1.18*Math.sin(a);
    beam(vane,V(0,0,0),V(x,.06,z),.044,MAT.steel);
    const cup=mesh(new THREE.SphereGeometry(.28,12,8,0,Math.PI),m.orange,vane,x,.14,z);
    cup.rotation.y=-a+.7;
  }
  batchStatic(vane);
  return vane;
}
function quadGateArt(art,site,m) {
  const r=site.radius,h=site.config.y;
  for(const s of [-1,1]){
    const x=s*(r+.3);
    cyl(art,.13,.27,h,x,h/2,0,MAT.steel,12);
    cyl(art,.45,.56,.7,x,.35,0,MAT.concrete,14);
    cyl(art,.17,.17,.64,x,h*.58,0,m.orange,12);
  }
  torus(art,r,.14,0,h,0,m.teal);
  for(let i=0;i<4;i++){
    const a=(i+.5)*Math.PI/2,x=Math.cos(a),y=Math.sin(a);
    beam(art,V(x*r,h+y*r,0),V(x*r*.73,h+y*r*.73,0),.048,MAT.steel);
    beam(art,V(x*r*.75,h+y*r*.75,0),V(x*r*.61,h+y*r*.61,0),.078,m.ready);
  }
  for(let i=0;i<8;i++){
    const arc=mesh(new THREE.TorusGeometry(r,.17,7,5,Math.PI/8),i%2?m.ready:m.orange,art,0,h,0);
    arc.rotation.z=i*Math.PI/4+.045;
  }
}
function quadCreateSite(q,key,previous) {
  const config=quadFieldSites[key], m=quadFieldMaterials();
  const art=new THREE.Group();
  art.name=config.name;art.position.set(config.x,terrainHeight(config.x,config.z),config.z);
  q.root.add(art);
  const site={config,art,point:V(),dock:V(0,.39,0),aim:V(0,4.55,0),wind:null,indicator:null};
  const type=config.kind;
  if(type==='gate'){
    site.radius=({easy:5.9,normal:5.35,hard:4.8})[S.droneDifficulty]||5.35;
    site.normal=V(config.x-previous.x,0,config.z-previous.z).normalize();
    art.rotation.y=Math.atan2(site.normal.x,site.normal.z);
    site.aim.y=config.y;
    quadGateArt(art,site,m);
  } else if(type==='van'){
    quadFieldCart(art,m);site.dock.set(0,1.10,3.6);site.aim.set(0,4.65,3.6);
  } else {
    const tile={base:0,shed:1,store:1,clinic:2,mast:3}[type];
    quadDeck(art,type==='shed'?8.25:5.2,tile,m);
    if(type==='shed'){
      quadShelter(art,m);site.dock.y=1.15;site.aim.y=4.35;
    }
    if(type==='store'||type==='clinic'){
      const van=artModel(type==='clinic'?'truck':'pickup',{depth:type==='clinic'?6.4:5.2});
      van.position.set(-5.6,0,-4.6);van.rotation.y=.64;art.add(van);
      const bar=block(art,2.3,.16,.28,-5.6,type==='clinic'?2.7:1.8,-4.75,m.ready,.07);bar.rotation.y=.64;
      for(const x of [-5.2,-3.6])block(art,1.2,.76,1.08,x,.45,2.5,m.canvas,.12);
    }
    if(type==='mast'){site.wind=quadFieldMast(art,m);site.aim.set(0,9.4,2);}
  }
  const x=type==='gate'?site.radius:type==='van'?-.92:3.55;
  const y=type==='gate'?config.y:type==='van'?2.2:1.35;
  const z=type==='van'?3.6:0;
  if(type!=='gate')cyl(art,.10,.17,y,x,y/2,z,MAT.steel,12);
  const signal=ball(art,type==='gate'?.33:.24,x,y+.10,z,m.light,1,.88,1);
  signal.castShadow=false;site.indicator=signal;
  batchStatic(art,[signal,...(site.wind?[site.wind]:[])]);
  art.updateWorldMatrix(true,false);
  site.point.copy(site.aim).applyMatrix4(art.matrixWorld);
  return site;
}
function quadCargoModel(kind) {
  const group=new THREE.Group(),m=quadFieldMaterials();
  group.name=quadCargoNames[kind];
  if(kind==='drone'){
    const lost=artModel('quad',{width:2.05});
    lost.position.y=.45;lost.rotation.z=.12;group.add(lost);
  } else {
    const shell=kind==='medicine'?m.teal:kind==='sample'?m.canvas:m.orange;
    block(group,1.18,.55,.90,0,.34,0,shell,.13);
    block(group,1.23,.11,.94,0,.65,0,MAT.dark,.07);
    for(const x of [-.35,.35])block(group,.08,.63,.95,x,.34,0,MAT.steel,.025);
    if(kind==='medicine'){
      block(group,.44,.015,.13,0,.72,0,MAT.white,.016);
      block(group,.13,.015,.45,0,.723,0,MAT.white,.016);
    }
    const handle=torus(group,.18,.039,0,.72,0,MAT.black);handle.scale.set(1.2,.72,1);
    batchStatic(group);
  }
  const sling=new THREE.Group();
  for(const x of [-.48,.48])for(const z of [-.28,.28])
    beam(sling,V(x,.57,z),V(x*.42,1.87,z*.54),.019,MAT.steel);
  batchStatic(sling);sling.visible=false;group.add(sling);
  return {kind,group,sling};
}
function quadRestCargo(cargo,site,unloaded=false) {
  site.art.add(cargo.group);cargo.group.scale.setScalar(1);
  cargo.group.position.copy(site.dock);
  if(site.config.kind!=='van'&&cargo.kind!=='drone')cargo.group.position.x+=unloaded?.75:-.75;
  cargo.group.rotation.set(0,.15,0);cargo.sling.visible=false;
}
function quadCarryCargo(cargo) {
  quadAircraft.add(cargo.group);
  const scale=1/quadAircraft.scale.y;
  cargo.group.position.set(0,-2.05*scale,.10);cargo.group.rotation.set(0,0,0);
  cargo.group.scale.setScalar(scale);cargo.sling.visible=true;
}
function resetQuadOperation() {
  if(!quadField)return;
  // A suspended payload is parented to the aircraft, outside the scenery root.
  if(quadField.carried)quadField.root.add(quadField.carried.group);
  quadField.root.traverse(disposeModelPart);
  quadField.root.removeFromParent();
  quadField=null;
}
function quadPlacePilot(location,target) {
  S.position.copy(location);S.velocity.set(0,0,0);
  S.yaw=Math.atan2(location.x-target.x,location.z-target.z);S.pitch=-.1;
  flight.previous.copy(S.position);chaseReady=false;
}
function startQuadOperation() {
  resetQuadOperation();
  const plan=quadOps[S.round-1];if(!plan)return;
  const root=new THREE.Group();root.name='Городская лётная служба';scene.add(root);
  const q=quadField={plan,root,sites:new Map(),cargo:new Map(),carried:null,step:0,elapsed:0,hold:0,
    elapsedAtFinish:0,recoveries:0,gentle:true,center:true,steady:true,previous:V(),checkpoint:V(),
    landing:null,bumpAt:-5,actionAt:-5,complete:false};
  const home=quadFieldSites[plan.home];
  q.sites.set(plan.home,quadCreateSite(q,plan.home,home));
  let previous=home;
  for(const [i,leg] of plan.steps.entries()){
    if(!q.sites.has(leg.site))q.sites.set(leg.site,quadCreateSite(q,leg.site,previous));
    previous=quadFieldSites[leg.site];
    if(leg.kind==='pick'){
      const cargo=quadCargoModel(leg.cargo);quadRestCargo(cargo,q.sites.get(leg.site));q.cargo.set(i,cargo);
    }
  }
  q.checkpoint.copy(q.sites.get(plan.home).point);q.checkpoint.y+=2.2;
  quadPlacePilot(q.checkpoint,q.sites.get(plan.steps[0].site).point);
  q.previous.copy(S.position);
}
function resumeQuadOperation() {
  const q=quadField;if(!q||q.complete)return;
  const target=q.sites.get(q.plan.steps[q.step].site).point;
  q.recoveries++;q.hold=0;q.landing=null;
  quadPlacePilot(q.checkpoint,target);
  q.previous.copy(S.position);
}
function quadNear(site) {
  return Math.hypot(S.position.x-site.point.x,S.position.z-site.point.z)<5.2 &&
    Math.abs(S.position.y-site.point.y)<2.8;
}
function quadAdvance(q) {
  const leg=q.plan.steps[q.step],site=q.sites.get(leg.site);
  site.indicator.material=quadFieldMaterials().ready;
  q.checkpoint.copy(site.point);
  q.checkpoint.y+=site.config.kind==='gate'?0:site.config.kind==='shed'?1:2.5;
  q.step++;q.hold=0;q.previous.copy(S.position);
  AudioFX.confirm();
  if(q.step===q.plan.steps.length){
    q.complete=true;q.elapsedAtFinish=q.elapsed;
    S.velocity.set(0,0,0);S.fpvDamageCd=Math.max(S.fpvDamageCd,3);
    toast('Аппарат на площадке. Вылет завершён.',3);
  }else{
    const next=q.plan.steps[q.step];
    toast(leg.kind==='pick'?'Груз на подвеске · '+q.sites.get(next.site).config.name:
      leg.kind==='drop'?'Груз принят · '+q.sites.get(next.site).config.name:
      leg.kind==='scan'?'Запись сохранена':'Створ пройден',1.9);
  }
}
function quadAction() {
  const q=quadField;
  if(!q||q.complete||S.phase!=='playing')return false;
  const leg=q.plan.steps[q.step],site=q.sites.get(leg.site);
  if((leg.kind!=='pick'&&leg.kind!=='drop')||!quadNear(site)||S.velocity.length()>8||q.elapsed-q.actionAt<.32)return false;
  if(leg.kind==='pick'){
    q.carried=q.cargo.get(q.step);quadCarryCargo(q.carried);
  }else{
    if(!q.carried||q.carried.kind!==leg.cargo)return false;
    quadRestCargo(q.carried,site,true);q.carried=null;
  }
  fieldCue('cargo-latch');
  q.actionAt=q.elapsed;
  if(S.velocity.length()>4)q.gentle=false;
  quadAdvance(q);return true;
}
function quadCheckGate(q,site) {
  const a=q.previous,b=S.position,n=site.normal,p=site.point;
  const before=(a.x-p.x)*n.x+(a.z-p.z)*n.z;
  const after=(b.x-p.x)*n.x+(b.z-p.z)*n.z;
  if(before*after>0||Math.abs(after-before)<.0001)return;
  const t=clamp(-before/(after-before),0,1);
  const x=lerp(a.x,b.x,t)-p.x,y=lerp(a.y,b.y,t)-p.y,z=lerp(a.z,b.z,t)-p.z;
  const offset=Math.hypot(x*n.z-z*n.x,y);
  if(offset>site.radius-.45)return;
  if(offset>site.radius*.60)q.center=false;
  quadAdvance(q);
}
function quadFieldContact(q) {
  const p=S.position;
  for(const {config,art} of q.sites.values()){
    const x=p.x-art.position.x,z=p.z-art.position.z,y=p.y-art.position.y;
    let hit=false;
    if(config.kind==='shed'&&Math.abs(x)<6.95&&Math.abs(z)<6.68){
      const roof=7.15+1.85*Math.sqrt(Math.max(0,1-(x/6.6)**2));
      const next=y-roof;
      const oldX=q.previous.x-art.position.x;
      const old=q.previous.y-art.position.y-7.15-1.85*Math.sqrt(Math.max(0,1-(oldX/6.6)**2));
      const throughRoof=Math.abs(oldX)<6.6&&Math.abs(q.previous.z-art.position.z)<6.4&&old*next<0;
      const column=Math.abs(Math.abs(x)-6.1)<.68&&Math.min(Math.abs(z),Math.abs(Math.abs(z)-5.8))<.68;
      hit=Math.abs(next)<.42||throughRoof||(column&&y<7.4);
    }else if(config.kind==='mast'){
      hit=y<10.55&&Math.hypot(x+2.1,z+2.3)<.76;
    }
    if(!hit)continue;
    p.copy(q.previous);S.velocity.set(0,0,0);
    if(q.elapsed-q.bumpAt>1.25){
      q.bumpAt=q.elapsed;S.shake=Math.max(S.shake,.07);
      AudioFX.burst(.11,.25,185,'tone');
      toast(config.kind==='shed'?'Касание навеса · вход под крышей открыт с торцов':'Касание мачты',1.8);
    }
    break;
  }
}
function quadTouchDown(q,site,dt) {
  if(!q.landing)q.landing={from:S.position.clone(),settled:V(site.point.x,site.art.position.y+1.23,site.point.z),elapsed:0};
  const landing=q.landing;
  landing.elapsed+=dt;
  const t=clamp(landing.elapsed/1.18,0,1);
  S.position.lerpVectors(landing.from,landing.settled,t*t*(3-2*t));
  S.velocity.set(0,0,0);S.fpvDamageCd=Math.max(S.fpvDamageCd,2.8);
  if(t>=1)quadAdvance(q);
}
function tickQuadOperation(dt) {
  const q=quadField;
  if(!q||S.phase!=='playing'||dt<=0)return;
  if(q.complete){
    if(q.landing){S.position.copy(q.landing.settled);S.velocity.set(0,0,0);}
    return;
  }
  q.elapsed+=dt;
  quadFieldContact(q);
  const leg=q.plan.steps[q.step],site=q.sites.get(leg.site);
  for(const other of q.sites.values()){
    if(other.wind)other.wind.rotation.y+=dt*(1.9+Math.min(Math.abs(env.wind),9)*.22);
    if(other.config.kind==='van'){
      const a=q.elapsed*.115;
      other.art.position.x=other.config.x+Math.sin(a)*22;
      other.art.position.z=other.config.z+(1-Math.cos(a))*5.3;
      other.art.rotation.y=Math.atan2(-22*Math.cos(a),-5.3*Math.sin(a));
      other.art.updateWorldMatrix(true,false);
      other.point.copy(other.aim).applyMatrix4(other.art.matrixWorld);
    }
  }
  site.indicator.scale.setScalar(1.12+.26*Math.sin(q.elapsed*4.1));
  if(q.landing)quadTouchDown(q,site,dt);
  else if(leg.kind==='gate')quadCheckGate(q,site);
  else if(leg.kind==='scan'||leg.kind==='land'){
    const held=quadNear(site)&&S.velocity.length()<=(leg.kind==='scan'?4.3:6);
    if(held)q.hold+=dt;
    else{
      if(leg.kind==='scan' && q.hold>.28)q.steady=false;
      q.hold=0;
    }
    if(leg.kind==='land'&&q.hold>=.52)quadTouchDown(q,site,dt);
    else if(leg.kind==='scan'&&q.hold>=2.45)quadAdvance(q);
  }
  q.previous.copy(S.position);
}
function quadReadout() {
  const q=quadField;
  if(!q)return {line:'',action:'',disabled:true,progress:0,bonus:false,care:false,complete:false,stagesLeft:0};
  const care={intact:q.recoveries===0,gentle:q.gentle,steady:q.steady,center:q.center}[q.plan.rule];
  if(q.complete)return {line:'Аппарат на площадке',action:'',disabled:true,complete:true,progress:1,
    bonus:q.elapsedAtFinish<=q.plan.limit,care,stagesLeft:0};
  const leg=q.plan.steps[q.step],site=q.sites.get(leg.site),near=quadNear(site),speed=S.velocity.length();
  const manual=leg.kind==='pick'||leg.kind==='drop';
  const act=leg.kind==='pick'?'Подцепить':leg.kind==='drop'?'Передать':'';
  const dock=near&&speed<=8;
  let line;
  if(leg.kind==='gate')line='Пролетите через створ';
  else if(leg.kind==='scan')line=q.hold>0?'Запись · '+Math.min(100,Math.round(q.hold/2.45*100))+'%':'Зависните у датчика';
  else if(leg.kind==='land')line=q.hold>0?'Посадка…':'Зависните над посадочной меткой';
  else line=near&&speed>8?'Замедлитесь для передачи':act+' · '+quadCargoNames[leg.cargo];
  return {line,action:act,disabled:!manual||!dock,point:site.point,pointName:site.config.name,
    progress:(q.step+(leg.kind==='scan'?q.hold/2.45:leg.kind==='land'?(q.landing?.elapsed||0)/1.18:0))/q.plan.steps.length,
    bonus:q.elapsed<=q.plan.limit,care,complete:false,stagesLeft:q.plan.steps.length-q.step};
}

// Each assignment adds a civil survey to the existing fixed-wing sortie.
const airSites = {
  station:{name:'Вокзал Ветрогорска',z:13225},
  crossing:{name:'Арочный мост',z:8290},
  tower:{name:'Башня Боровых Высот',z:3345},
  meadow:{name:'Луговая',z:14365},
  field:{name:'Еловка',z:11120},
  ridge:{name:'Опушка',z:5220},
  village:{name:'Дальние Поля',z:1390},
  wetNorth:{name:'Передний край осадков',z:8830},
  wetSouth:{name:'Дальний край осадков',z:8130},
  forestNorth:{name:'Лесная просека',z:6160},
  forestSouth:{name:'Поляна у просёлка',z:5500}
};
const airStop = (place,kind,x,y)=>({place,kind,x,y});
const airOps = [
  {title:'Проверка эфира',brief:'Пройдите через две бирюзовые рамки над вокзалом и мостом. Приёмник записывает сигнал при пересечении.',stops:[airStop('station','relay',0,62),airStop('crossing','relay',-8,65)]},
  {title:'Метеолента',brief:'Снимите две пробы по краям полосы осадков. В каждой рамке удерживайте аппарат до заполнения шкалы.',band:8480,stops:[airStop('wetNorth','sample',-6,68),airStop('wetSouth','sample',12,56)]},
  {title:'Вечерняя электричка',brief:'Сфотографируйте поезд с воздуха кнопкой «Снять кадр». Передайте снимок у водонапорной башни.',stops:[airStop('station','photo',-14,64),airStop('tower','relay',12,69)]},
  {title:'Почтовая линия',brief:'Доставьте три радиописьма, последовательно пройдя через ворота связи над посёлками.',stops:[airStop('meadow','relay',2,63),airStop('field','relay',-22,52),airStop('village','relay',17,65)]},
  {title:'Береговой альбом',brief:'Снимите мост и его берег, затем передайте обе записи над лесной опушкой.',stops:[airStop('wetNorth','photo',5,70),airStop('crossing','photo',14,56),airStop('ridge','relay',-15,63)]},
  {title:'Лесной дождь',brief:'Приёмник у Еловки задаёт начало записи. Возьмите две пробы внутри лесного фронта осадков.',band:5830,stops:[airStop('field','relay',14,63),airStop('forestNorth','sample',-13,77),airStop('forestSouth','sample',19,54)]},
  {title:'Дежурные часы',brief:'Вышлите диспетчеру фотографии станционных часов и верхней галереи башни.',stops:[airStop('station','photo',-24,55),airStop('tower','photo',16,75)]},
  {title:'От реки до леса',brief:'У моста зарегистрируйте сигнал, за поселением выдержите замер, затем сфотографируйте башню.',band:5510,stops:[airStop('crossing','relay',16,61),airStop('forestSouth','sample',-18,70),airStop('tower','photo',20,59)]},
  {title:'Три высоты',brief:'Ведите метеозапись над тремя разными участками. У каждой рамки своя высота.',band:8480,stops:[airStop('field','sample',-20,52),airStop('wetNorth','sample',8,81),airStop('ridge','sample',17,63)]},
  {title:'Воздушный атлас',brief:'Завершите городской атлас. Снимите электричку, проведите замер у моста и передайте архив у башни.',band:8410,stops:[airStop('station','photo',-19,72),airStop('crossing','sample',8,54),airStop('tower','relay',20,72)]}
].map((mission,i)=>({...mission,bonusLabel:'Записать все точки маршрута',
  careLabel:i<3?'Одну запись выполнить в центре рамки':'Две записи выполнить в центре рамок',
  needed:i<3?1:2}));
const airKindText = {relay:'Сигнал',sample:'Замер',photo:'Снимок'};
let airRun = null, airSet = null;

function startAirOperation() {
  resetAirOperation();
  const plan=airOps[S.round-1];
  if (!plan || !isPlane()) return;
  if (!airSet) airSet=buildAirSurveySet();
  airSet.root.visible=true;
  for(const cover of airSet.cover)settlementCover.push(cover);
  airRun={plan,reserve:S.droneReserve,speed:1,elapsed:0,message:'',until:0,
    stops:plan.stops.map(stop=>({...stop,name:airSites[stop.place].name,
      point:V(stop.x,stop.y,airSites[stop.place].z),status:'open',held:0,centered:0,fine:false}))};
  for(const landmark of airSet.landmarks)landmark.visible=false;
  airSet.marker.visible=false;
  airSet.curtain.visible=Number.isFinite(plan.band);
  if(airSet.curtain.visible)airSet.curtain.position.z=plan.band;
  updateAirSurveyVisuals();
}
function resetAirOperation() {
  if(airSet){
    airSet.root.visible=false;
    airSet.rain.visible=false;
    for(const cover of airSet.cover){
      const index=settlementCover.indexOf(cover);
      if(index>=0)settlementCover.splice(index,1);
    }
  }
  airRun=null;
}
function currentAirStop(){return airRun?.stops.find(stop=>stop.status==='open');}
function airBounds(stop,point=S.position) {
  const dx=(point.x-stop.point.x)/46,dy=(point.y-stop.point.y)/24,dz=point.z-stop.point.z;
  const depth=stop.kind==='photo'?114:stop.kind==='sample'?102:0;
  const cross=dx*dx+dy*dy;
  return {dz,depth,inside:Math.abs(dz)<=depth && cross<=1,center:cross<=.33 && Math.abs(dz)<=depth*.8};
}
function airRecord(stop,fine) {
  if(stop.status!=='open')return;
  stop.status='recorded';stop.fine=fine;airRun.speed=1;
  airRun.message=(stop.kind==='photo'?'Снимок сохранён':stop.kind==='relay'?'Сигнал записан':'Замер сохранён')+' · '+stop.name;
  airRun.until=airRun.elapsed+2.8;
  AudioFX.confirm();
  if(stop.kind==='photo')fieldCue('survey-shutter');
  toast(airRun.message,2.8);
}
function airCanHurry(){
  if(!airRun || S.phase!=='playing' || !isPlane() || launch.active || flight.impacted || flight.nearBase)return false;
  const z=S.position.z, target=flight.target;
  if(!target || z-target.origin.z<720 || routeCityAt(z,80) || routeAction.event)return false;
  const stop=currentAirStop();
  if(stop && Math.abs(z-stop.point.z)<320)return false;
  if(Number.isFinite(airRun.plan.band) && Math.abs(z-airRun.plan.band)<430)return false;
  if(routeEncounters.some(event=>z>event.z-100&&z<event.z+185))return false;
  if(routeSectors.some(sector=>Math.abs(z-sector.z)<305))return false;
  return !hostileMissiles.some(m=>m.pos.distanceToSquared(S.position)<400*400)
    && !routeHelicopters.some(h=>h.tracking && h.model.position.distanceToSquared(S.position)<280*280);
}
function airTimeScale(){
  if(!airRun || !airCanHurry()){
    if(airRun)airRun.speed=1;
    return 1;
  }
  return airRun.speed;
}
function airAction(){
  if(!airRun || S.phase!=='playing' || !isPlane() || launch.active || flight.impacted)return false;
  const stop=currentAirStop();
  if(stop?.kind==='photo'){
    const zone=airBounds(stop);
    if(zone.inside){airRecord(stop,zone.center);return true;}
  }
  if(!airCanHurry())return false;
  airRun.speed=airRun.speed===1?2:1;
  return true;
}
function tickAirOperation(dt){
  if(!airRun || S.phase!=='playing' || !isPlane() || launch.active || flight.impacted || dt<=0)return;
  const run=airRun;
  run.elapsed+=dt;
  if(S.droneReserve<run.reserve){
    run.reserve=S.droneReserve;run.speed=1;run.until=0;
    for(const stop of run.stops){
      if(stop.status==='missed' && S.position.z>stop.point.z+35)stop.status='open';
      if(stop.status==='open')stop.held=stop.centered=0;
    }
  }
  if(run.speed>1 && !airCanHurry())run.speed=1;
  const stop=currentAirStop();
  if(stop){
    const zone=airBounds(stop);
    if(stop.kind==='sample'){
      if(zone.inside){
        stop.held+=dt;
        if(zone.center)stop.centered+=dt;
        if(stop.held>=.78)airRecord(stop,stop.centered>=.38);
      }else stop.held=stop.centered=0;
    }
    if(stop.kind==='relay' && flight.previous.z>=stop.point.z && S.position.z<=stop.point.z){
      const span=flight.previous.z-S.position.z;
      const t=span>0?(flight.previous.z-stop.point.z)/span:0;
      const sample=airSet.crossing.lerpVectors(flight.previous,S.position,t);
      sample.z=stop.point.z;
      const crossing=airBounds(stop,sample);
      if(crossing.inside)airRecord(stop,crossing.center);
    }
    if(stop.status==='open' && zone.dz < -Math.max(25,zone.depth+4)){
      stop.status='missed';run.message='Точка пройдена без записи · '+stop.name;run.until=run.elapsed+2.7;
    }
  }
  updateAirSurveyVisuals();
}
function airReadout(){
  if(!airRun)return {line:'',action:'',disabled:true,progress:0,bonus:false,care:false};
  const run=airRun,stop=currentAirStop(),count=run.stops.filter(s=>s.status==='recorded').length;
  const zone=stop&&airBounds(stop);
  const canPhoto=stop?.kind==='photo' && zone.inside;
  const calm=airCanHurry();
  const short=stop?airKindText[stop.kind]+' · '+stop.name+' · '+formatDistance(Math.abs(zone.dz)):'Маршрут пройден';
  const line=run.elapsed<run.until?run.message:stop?.kind==='sample'&&stop.held>0?
    'Метеопроба '+Math.min(100,Math.round(stop.held/.78*100))+'%':canPhoto?'Объект в кадре · нажмите «Снять кадр»':short;
  return {line:line+' · '+count+'/'+run.stops.length,
    action:canPhoto?'Снять кадр':run.speed>1?'Вернуть ×1':calm?'Ускорить ×2':'Время ×1',
    disabled:!canPhoto&&!calm,progress:count/run.stops.length,bonus:count===run.stops.length,
    care:run.stops.filter(s=>s.fine).length>=run.plan.needed,point:stop?.point,pointName:stop?.name};
}

function airEnamel(parent,material,index,width,height,x,y,z,yaw=0) {
  const rect=index===3?[801,8,1004,212]:[2,index*168+2,782,index*168+158];
  const geometry=new THREE.PlaneGeometry(width,height);
  const uv=geometry.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setXY(i,lerp(rect[0],rect[2],uv.getX(i))/1024,
    1-lerp(rect[3],rect[1],uv.getY(i))/512);
  const sign=mesh(geometry,material,parent,x,y,z);
  sign.rotation.y=yaw;
  sign.castShadow=false;
  return sign;
}

function stationScene(root,mats){
  const rail=-44;
  for(const x of [rail-1.45,rail+1.45])block(root,.22,.30,490,x,.40,0,MAT.steel,.065);
  const ties=new THREE.InstancedMesh(new THREE.BoxGeometry(4.1,.32,.65),MAT.wood,120);
  const matrix=new THREE.Matrix4();
  for(let i=0;i<ties.count;i++){matrix.makeTranslation(rail,.13,-238+i*4);ties.setMatrixAt(i,matrix);}
  ties.computeBoundingSphere();root.add(ties);
  block(root,14,1.58,118,-55,.78,0,MAT.concrete,.32);
  block(root,.55,.09,117,-48.6,1.62,0,mats.cream,.025);
  block(root,13,.65,97,-55.4,8.2,0,mats.green,.3);
  block(root,9.8,.35,94,-55.4,8.74,0,mats.cream,.18);
  for(let z=-39;z<=40;z+=13){
    cyl(root,.19,.27,7,-55,4.8,z,mats.cream,9);
    beam(root,V(-55,5.7,z),V(-50,8.2,z),.15,mats.cream);
    beam(root,V(-55,5.7,z),V(-60,8.2,z),.15,mats.cream);
  }
  block(root,8,7.6,25,-60.4,4.95,19,mats.brick,.25);
  for(let z=10;z<29;z+=4)block(root,.15,2.3,2.7,-56.3,5.3,z,mats.window,.12);
  block(root,6.4,15.8,6.2,-59.6,8.4,50,mats.brick,.22);
  block(root,7.2,.47,7,-59.6,16.4,50,mats.cream,.22);
  const cupola=lathe(root,[[3.7,0],[3.45,.3],[2.2,2.5],[.35,4],[.12,4.4]],mats.green,-59.6,16.5,50,8);
  cupola.rotation.y=Math.PI*.125;
  for(const yaw of [0,Math.PI*.5])airEnamel(root,mats.sign,3,4.7,4.7,-59.6+Math.sin(yaw)*3.25,13.2,50+Math.cos(yaw)*3.24,yaw);
  airEnamel(root,mats.sign,0,11.6,2.4,-54,7.5,48.95);
  const train=new THREE.Group();
  train.name='Пригородная электричка';root.add(train);
  for(let n=0;n<3;n++){
    const z=n*17.4;
    block(train,3.7,3.65,16.8,0,2.85,z,mats.cream,.49);
    block(train,3.83,1.63,16.87,0,1.94,z,mats.green,.28);
    block(train,3.6,.34,15.5,0,4.8,z,MAT.steel,.17);
    for(const dz of [-6.6,-4.4,-2.2,0,2.2,4.4,6.6]){
      for(const side of [-1,1])block(train,.15,1.32,1.56,side*1.87,3.65,z+dz,mats.window,.14);
    }
    for(const side of [-1,1])for(const dz of [-5.4,5.4]){
      const wheel=cyl(train,.72,.72,.26,side*1.28,.82,z+dz,MAT.rubber,12);
      wheel.rotation.z=Math.PI/2;
    }
    if(n<2)block(train,2.75,2.5,1.3,0,2.75,z+8.65,MAT.dark,.28);
  }
  for(const z of [-8.48,43.28]){
    block(train,2.88,1.26,.13,0,3.57,z,mats.window,.24);
    for(const x of [-1.16,1.16])ball(train,.17,x,2.45,z+Math.sign(z)*.08,lampMat,1,1,.55);
  }
  train.position.set(rail,0,-30);
  batchStatic(root,[train]);batchStatic(train);
  return train;
}

function riversideScene(root,mats,cover){
  const span=144;
  const rise=z=>3.6+26*(1-(2*z/span)**2);
  for(const side of [-1,1]){
    const x=side*19.1;
    for(const offset of [0,1.5]){
      const curve=new THREE.QuadraticBezierCurve3(V(x,3.6+offset,-72),V(x,55.6+offset,0),V(x,3.6+offset,72));
      mesh(new THREE.TubeGeometry(curve,28,offset?.45:.82,8,false),mats.green,root);
    }
    for(let z=-70;z<=70;z+=10){
      beam(root,V(x,1.0,z),V(x,rise(z),z),.22,mats.cream);
      if(z<69)beam(root,V(x,rise(z)+1.4,z),V(x,rise(z+10),z+10),.16,mats.green);
    }
    for(const z of [-74,74]){
      block(root,4.1,5.7,7.2,x,2.45,z,MAT.concrete,.45);
      ball(root,.75,x,6.4,z,lampMat);
    }
    for(let z=-70;z<71;z+=10){
      cover.buildings.push(new THREE.Box3(V(x-1.0,0,root.position.z+z-.32),
        V(x+1,rise(z)+1.8,root.position.z+z+.32)));
    }
  }
  for(const z of [-42,-14,14,42]){
    beam(root,V(-19,rise(z)+1.4,z),V(19,rise(z)+1.4,z),.53,mats.green);
    beam(root,V(-18,rise(z)+.85,z),V(-10,rise(z)-1.45,z),.27,mats.green);
    beam(root,V(18,rise(z)+.85,z),V(10,rise(z)-1.45,z),.27,mats.green);
    cover.buildings.push(new THREE.Box3(V(-20,rise(z)+.5,root.position.z+z-.6),V(20,rise(z)+2.1,root.position.z+z+.6)));
  }
  airEnamel(root,mats.sign,1,12.5,2.54,0,rise(42)+.8,42.65);
  batchStatic(root);
}

function waterTowerScene(root,mats,cover){
  const x=50;
  for(const [r,y,h] of [[13,.65,1.4],[11.1,1.55,.65]])cyl(root,r,r+.45,h,x,y,0,MAT.concrete,32);
  lathe(root,[[7,1.8],[7.1,2.55],[6.4,2.8],[5.2,23],[5.6,24.6],[6.4,25.0]],
    mats.brick,x,0,0,28);
  for(const y of [4,12.2,20.5])cyl(root,6.5-y*.045,6.88-y*.044,.47,x,y,0,MAT.concrete,28);
  lathe(root,[[5.6,23.8],[6.2,24.2],[8.9,27.6],[9.4,29.0],[9.4,36.2],[9.7,36.6],[9.7,37.0]],
    mats.green,x,0,0,36);
  for(const y of [29.0,31.5,34.6,36.9])cyl(root,9.53,9.53,.19,x,y,0,mats.cream,36);
  for(let n=0;n<16;n++){
    const a=n*TAU/16,s=Math.sin(a),c=Math.cos(a);
    beam(root,V(x+s*5.9,22.4,c*5.9),V(x+s*9.3,26.8,c*9.3),.18,mats.green);
    if(n%2===0){
      const pane=block(root,1.23,3.65,.18,x+s*5.8,16,c*5.8,mats.window,.25);
      pane.rotation.y=a;
    }
  }
  cyl(root,9.7,9.45,.48,x,26.9,0,mats.cream,36);
  lathe(root,[[10,36.9],[10.25,37.2],[9.5,37.8],[5,40.9],[1.35,42.7],[.42,43]],mats.green,x,0,0,36);
  cyl(root,.14,.24,4.3,x,44.9,0,MAT.steel,10);
  airEnamel(root,mats.sign,2,10.8,2.2,x,30.8,9.57);
  const wind=new THREE.Group();wind.name='Анемометр';wind.position.set(x,47,0);root.add(wind);
  for(let i=0;i<3;i++){
    const a=i*TAU/3,dx=Math.cos(a)*1.8,dz=Math.sin(a)*1.8;
    beam(wind,V(0,0,0),V(dx,0,dz),.1,MAT.steel);ball(wind,.47,dx,0,dz,mats.cream,1,.6,.9);
  }
  cover.buildings.push(new THREE.Box3(V(x-5.7,0,root.position.z-5.7),V(x+5.7,26,root.position.z+5.7)),
    new THREE.Box3(V(x-8.6,26.3,root.position.z-8.6),V(x+8.6,42.2,root.position.z+8.6)));
  batchStatic(root,[wind]);batchStatic(wind);
  return wind;
}

function buildAirSurveySet(){
  const root=new THREE.Group();
  root.name='Гражданская авиатрасса';
  approachWorld.add(root);
  const enamel=artTexture('civic-enamel');
  const mats={
    sign:new THREE.MeshStandardMaterial({map:enamel,emissiveMap:enamel,emissive:0xffffff,emissiveIntensity:.20,roughness:.63}),
    cream:new THREE.MeshStandardMaterial({color:0xe3d6b5,roughness:.72}),
    green:new THREE.MeshStandardMaterial({color:0x477772,metalness:.33,roughness:.61}),
    brick:new THREE.MeshStandardMaterial({color:0xac7154,roughness:.94,map:artTexture('concrete')}),
    window:new THREE.MeshStandardMaterial({color:0x324952,metalness:.46,roughness:.25,emissive:0xd5a66a,emissiveIntensity:.18})
  };
  const labels=['Вокзал Ветрогорска','Арочный мост Ясноречья','Водонапорная башня'];
  const offsets=[208,0,26];
  const landmarks=routeCities.map((city,i)=>{
    const group=new THREE.Group();group.name=labels[i];group.position.z=city.centerZ+offsets[i];root.add(group);
    return group;
  });
  const cover=landmarks.map(group=>({minZ:group.position.z-250,maxZ:group.position.z+250,buildings:[]}));
  const stationZ=landmarks[0].position.z;
  cover[0].buildings.push(new THREE.Box3(V(-63,0,stationZ+46.8),V(-56.2,20.7,stationZ+53.2)),
    new THREE.Box3(V(-61.9,7.8,stationZ-48),V(-48.8,8.95,stationZ+48)));
  const train=stationScene(landmarks[0],mats);
  riversideScene(landmarks[1],mats,cover[1]);
  const wind=waterTowerScene(landmarks[2],mats,cover[2]);

  const marker=new THREE.Group();
  marker.name='Рамка гражданской отметки';root.add(marker);
  const verts=[];
  function bar(x,y,w,h){verts.push(x,y,0,x+w,y,0,x+w,y+h,0,x,y,0,x+w,y+h,0,x,y+h,0);}
  for(const x of [-1,1])for(const y of [-1,1]){
    bar(x<0?-1:.65,y<0?-1:.977,.35,.023);
    bar(x<0?-1:.986,y<0?-1:.68,.014,.32);
  }
  const ring=new THREE.BufferGeometry();ring.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));
  const rim=new THREE.MeshBasicMaterial({color:0x95e5ce,side:THREE.DoubleSide,transparent:true,
    depthWrite:false,toneMapped:false,fog:false,opacity:.76});
  const brackets=new THREE.Mesh(ring,rim);marker.add(brackets);
  const curtain=new THREE.Group();curtain.name='Полоса осадков';root.add(curtain);
  const cloudMaterial=new THREE.ShaderMaterial({uniforms:{clouds:{value:frontMap},age:{value:0},tint:{value:new THREE.Color()}},
    transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    vertexShader:`varying vec2 sheet;void main(){sheet=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 sheet;uniform sampler2D clouds;uniform float age;uniform vec3 tint;
      void main(){float flank=1.-smoothstep(.27,.5,abs(sheet.x-.5));
      float h=smoothstep(0.,.19,sheet.y)*(1.-smoothstep(.51,1.,sheet.y));
      float cloud=texture2D(clouds,vec2(.27+sheet.x*.35+age*.00028,.23+sheet.y*.54)).r;
      float streak=.5+.5*sin(sheet.x*92.+sheet.y*4.3+.72*sin(sheet.x*47.-age*.14));
      float a=flank*h*(.065+.22*cloud+.047*streak);if(a<.008)discard;
      gl_FragColor=vec4(tint,a);
      #include <colorspace_fragment>
      }`
  });
  for(const z of [-265,240]){
    const sheet=new THREE.Mesh(new THREE.PlaneGeometry(1040,215),cloudMaterial);
    sheet.position.set(z<0?40:-72,102,z);sheet.rotation.y=z<0?-.16:.12;sheet.renderOrder=1;curtain.add(sheet);
  }
  const rain=new THREE.Mesh(precipitation.geometry,precipitation.material.clone());
  rain.name='Осадки внутри полосы';rain.frustumCulled=false;rain.renderOrder=3;rain.visible=false;root.add(rain);
  return {root,landmarks,cover,train,wind,mats,marker,rim,curtain,cloudMaterial,rain,crossing:V()};
}

function updateAirSurveyVisuals(){
  const run=airRun,set=airSet,z=S.position.z;
  for(const group of set.landmarks)group.visible=Math.abs(z-group.position.z)<2200;
  set.train.position.z=-23+Math.sin(run.elapsed*.077)*155;
  set.wind.rotation.y=run.elapsed*2.45;
  set.mats.window.emissiveIntensity=env.time==='night'?.82:env.time==='dusk'?.39:.09;
  const stop=currentAirStop(),dz=stop?z-stop.point.z:Infinity;
  set.marker.visible=!!stop && dz>-26 && dz<910 && !launch.active;
  if(set.marker.visible){
    set.marker.position.copy(stop.point);set.marker.scale.set(46,24,1);
    set.rim.color.setHex(stop.kind==='photo'?0xffdda6:stop.kind==='sample'?0x99d2f7:0x9ce2c2);
    set.rim.opacity=.80*(1-THREE.MathUtils.smoothstep(dz,670,910))*THREE.MathUtils.smoothstep(Math.abs(dz),4,36);
  }
  const band=run.plan.band;
  set.curtain.visible=Number.isFinite(band)&&Math.abs(z-band)<1500;
  if(set.curtain.visible){
    set.cloudMaterial.uniforms.age.value=run.elapsed;
    set.cloudMaterial.uniforms.tint.value.setHex(env.time==='night'?0x283e53:0x647b8c);
  }
  const strength=Number.isFinite(band)?1-THREE.MathUtils.smoothstep(Math.abs(z-band),190,495):0;
  set.rain.visible=strength>.01 && !launch.active;
  if(set.rain.visible){
    const u=set.rain.material.uniforms;
    u.time.value=run.elapsed+17;
    u.snow.value=env.season==='winter'?1:0;
    u.tint.value.copy(weatherUniforms.tint.value);
    u.opacity.value=strength*(env.weather==='rain'?.27:.73);
    u.pixelsPerNdc.value=innerHeight*(renderer.getPixelRatio?.()||1)*.5;
  }
}

// The four careers share presentation and save rules. Each owns its scene, decisions and score.
const operationTracks = {
  aa:{name:'Расчёт ПВО',image:'aa',tab:'dossierAA',missions:districtOps,start:startDistrictOperation,tick:tickDistrictOperation,read:districtReadout,act:districtAction,reset:resetDistrictOperation,
    goal:'Отразить волну',intro:'Держите оборону и ведите городскую смену. Состояние электростанции видно по окнам и фонарям квартала.'},
  mlrs:{name:'Расчёт РСЗО',image:'mlrs',tab:'dossierMLRS',missions:crewOps,start:startCrewOperation,tick:tickCrewOperation,read:crewReadout,act:crewAction,reset:resetCrewOperation,
    goal:'Выполнить основное задание расчёта',intro:'Десять заданий для расчёта. Между пусками решайте, куда отправить ремонтную машину и кому передать оборудование.'},
  quad:{name:'Квадрокоптер',image:'quad',tab:'dossierQuad',missions:quadOps,start:startQuadOperation,tick:tickQuadOperation,read:quadReadout,act:quadAction,reset:resetQuadOperation,
    goal:'Завершить полётное задание',intro:'Пройдите смену городской лётной службы. Забирайте грузы, осматривайте объекты с воздуха и возвращайте аппарат на площадку.'},
  plane:{name:'Самолётный БПЛА',image:'plane',tab:'dossierPlane',missions:airOps,start:startAirOperation,tick:tickAirOperation,read:airReadout,act:airAction,reset:resetAirOperation,
    goal:'Завершить основной вылет',intro:'По пути через три города выполните маршрутные поручения. В спокойном небе можно включить двойной темп.'}
};
const operation = {
  format:safeRead('rubezhCampaignFormat')==='classic'?'classic':'operations',
  key:null, track:null, live:false, replay:false, result:null, expanded:!touch,
  last:null, panelIn:0, actionReady:false, boardOpen:false, boardKey:'aa', boardRound:1
};
const opCursor = V();
function careerKey(role=S.role, type=droneSettings.type) {
  return role==='fpv' ? (type==='plane'?'plane':'quad') : role==='mlrs'?'mlrs':'aa';
}
function opRunning(key) { return operation.live && (!key || operation.key===key); }
function opQuad() { return S.campaign==='operations' && S.role==='fpv' && !isPlane(); }
function opSaveKey(key) { return 'rubezh.17.'+key+'.checkpoint'; }
function storedJSON(key) {try{return JSON.parse(safeRead(key)||'null');}catch(e){return null;}}
function careerBest(key) {
  const data=storedJSON('rubezh.17.'+key+'.records');
  return Array.from({length:10},(_,i)=>{
    const r=Array.isArray(data)?data[i]:null;
    return r && r.success===true && typeof r.bonus==='boolean' && typeof r.care==='boolean' &&
      Number.isFinite(r.seconds) && r.seconds>=0 ? r : null;
  });
}
function marks(record) {return record?.success ? 1+Number(record.bonus)+Number(record.care) : 0;}
function stars(record) {const n=marks(record);return '★'.repeat(n)+'☆'.repeat(3-n);}
function opTime(seconds) {return Math.floor(seconds/60)+' мин '+pad(seconds%60)+' с';}
function opPlan() {return operationTracks[operation.key]?.missions[S.round-1];}
function opCriteria(key,round) {
  const track=operationTracks[key], plan=track.missions[round-1];
  const goal=key==='mlrs'?strikeOrders[strikeCampaign[round-1].kind]:track.goal;
  return [goal,plan.bonusLabel,plan.careLabel];
}
function writeCriteria(id,labels,record) {
  const list=$(id);
  list.innerHTML='';
  const checks=record?[record.success,record.bonus,record.care]:null;
  labels.forEach((label,i)=>{
    const line=document.createElement('li');
    line.textContent=label;
    if(checks)line.dataset.met=String(!!checks[i]);
    list.appendChild(line);
  });
}
function setOpText(id,value) {
  const element=$(id);
  if(element.textContent!==value)element.textContent=value;
}
function resetActiveOperation() {
  if(operation.live)operation.track.reset();
  operation.live=false;
  operation.last=null;
  operation.actionReady=false;
  $('opPanel').classList.add('hidden');
  $('opWaypoint').classList.add('hidden');
}
function setupOperationRun(replayRound) {
  resetActiveOperation();
  S.campaign=S.role==='mog'?'classic':operation.format;
  operation.key=careerKey(S.role,S.droneType);
  operation.track=operationTracks[operation.key];
  operation.replay=S.campaign==='operations' && !!replayRound;
  operation.result=null;
  setOpText('restartLabel','Новая операция');
  for(const id of ['opSummary','opEndSummary','opRetry','opHangar','opPauseBrief'])$(id).classList.add('hidden');
}
function startOperationRound() {
  if(S.campaign!=='operations')return;
  operation.result=null;
  operation.live=true;
  operation.expanded=!touch;
  operation.panelIn=0;
  operation.track.start();
  refreshOperationPanel();
}
function updateOperationSimulation(dt) {
  if(!operation.live || S.phase!=='playing' || strike.mapOpen)return;
  operation.track.tick(dt);
  operation.panelIn-=dt;
  if(operation.panelIn<=0){operation.panelIn=.12;refreshOperationPanel();}
}
function operationCommand(alternate=false) {
  if(!operation.live || S.phase!=='playing'||strike.mapOpen)return false;
  const status=operation.track.read();
  if(alternate ? !status.altAction || status.altDisabled : !status.action || status.disabled)return false;
  const changed=operation.track.act(alternate);
  if(changed!==false&&['aa','mlrs'].includes(operation.key))fieldCue('dispatch-relay');
  refreshOperationPanel();
  return changed!==false;
}
function refreshOperationPanel() {
  const active=operation.live && S.phase==='playing' && !strike.mapOpen;
  $('opPanel').classList.toggle('hidden',!active);
  if(!active){$('opWaypoint').classList.add('hidden');return;}
  const status=operation.track.read();
  operation.last=status;
  const ready=!!status.action && !status.disabled;
  const alternative=!!status.altAction && !status.altDisabled;
  $('opPanel').dataset.ready=String(ready||alternative);
  $('opPanel').dataset.expanded=String(operation.expanded);
  $('opExpand').setAttribute('aria-expanded',String(operation.expanded));
  const title=opPlan().title;
  setOpText('opPanelTitle',operation.expanded?title:(ready||alternative?'Связь · ':'Задание · ')+title);
  setOpText('opLine',status.line||opPlan().brief);
  $('opFill').style.width=(clamp(Number(status.progress)||0,0,1)*100)+'%';
  for(const [id,label,disabled,key] of [['opAction',status.action,status.disabled,'T'],['opAlt',status.altAction,status.altDisabled,'Y']]){
    const b=$(id);b.classList.toggle('hidden',!label);b.disabled=!!disabled||!label;
    if(label)setOpText(id,touch?label:label+'  ['+key+']');
  }
  if(opQuad()){
    const label=status.action||'Действие';
    $('mobileFire').disabled=!ready;
    $('mobileFire').setAttribute('aria-label',label);
    setOpText('mobileFire',label);
  }
}
function positionOperationMarker() {
  const status=operation.last,point=status?.point;
  const visible=operation.live && S.phase==='playing' && !strike.mapOpen && !!point;
  const el=$('opWaypoint');el.classList.toggle('hidden',!visible);
  if(!visible)return;
  camera.updateMatrixWorld(true);
  opCursor.copy(point).applyMatrix4(camera.matrixWorldInverse);
  const behind=opCursor.z>=-.01,side=opCursor.x<0?-1:1;
  opCursor.applyMatrix4(camera.projectionMatrix);
  const off=behind || Math.abs(opCursor.x)>.88 || Math.abs(opCursor.y)>.74;
  const x=behind?(side<0?0:innerWidth):innerWidth*(.5+opCursor.x*.5);
  const y=behind?innerHeight*.49:innerHeight*(.5-opCursor.y*.5);
  el.style.left=clamp(x,70,innerWidth-70)+'px';
  el.style.top=clamp(y,Math.min(114,innerHeight*.22),innerHeight-Math.min(116,innerHeight*.24))+'px';
  let glyph='◇';
  if(off)glyph=behind||Math.abs(opCursor.x)>.88?(x<innerWidth*.5?'‹':'›'):(y<innerHeight*.5?'⌃':'⌄');
  setOpText('opWaypointGlyph',glyph);
  setOpText('opWaypointText',(status.pointName||'Задание')+' · '+formatDistance(S.position.distanceTo(point)));
}
function recordOperationResult(success) {
  if(!operation.live || operation.result)return;
  const status=operation.track.read();
  const record={success,bonus:!!status.bonus && success,care:!!status.care && success,
    seconds:Math.max(0,Math.round(S.waveClock))};
  operation.result=record;
  if(!success)return;
  const bonus=180*Number(record.bonus)+220*Number(record.care);
  record.award=operation.replay?0:bonus;
  S.money+=record.award;
  S.roundEarned+=record.award;
  const records=careerBest(operation.key),previous=records[S.round-1];
  if(marks(record)>marks(previous) || marks(record)===marks(previous)&&record.seconds<previous.seconds){
    records[S.round-1]=record;
    safeStore('rubezh.17.'+operation.key+'.records',JSON.stringify(records));
  }
}
function renderOpReport(ending=false) {
  if(S.campaign!=='operations')return;
  const result=operation.result,plan=opPlan();
  const box=ending?'opEndSummary':'opSummary';
  $(box).classList.toggle('hidden',!result);
  $('opPanel').classList.add('hidden');
  $('opWaypoint').classList.add('hidden');
  if(!result || !plan)return;
  const prefix=ending?'opEnd':'opResult';
  setOpText(prefix+'Marks',stars(result));
  $(prefix+'Marks').setAttribute('aria-label','Звёзд '+marks(result)+' из 3');
  setOpText(prefix+'Time',opTime(result.seconds)+(result.award?' · Премия +'+money(result.award):''));
  writeCriteria(prefix+'List',opCriteria(operation.key,S.round),result);
}
function operationWorkshop() {
  if(S.campaign!=='operations')return;
  const plan=opPlan(),next=operation.track.missions[S.round];
  setOpText('workshopTitle',plan.title);
  setOpText('workshopDescription','Смена завершена. Можно подготовить технику или вернуться в ангар.');
  setOpText('nextWaveNote',next?next.title+' · '+next.brief:'');
  setOpText('intactLabel','ЗАДАНИЙ ПРОЙДЕНО');
  setOpText('intactCount',careerBest(operation.key).filter(Boolean).length+' / 10');
  $('opHangar').classList.remove('hidden');
  if(operation.key==='aa')syncDistrictPower();
  renderOpReport();
}
function operationEnding(win) {
  if(S.campaign!=='operations')return;
  const records=careerBest(operation.key);
  setOpText('endingKicker','ЖИВАЯ ЛИНИЯ / '+operation.track.name.toUpperCase());
  if(win){
    setOpText('endingTitle',operation.replay?'Повтор завершён.':'Кампания пройдена.');
    setOpText('endingDescription',operation.replay?opPlan().title:'Все десять заданий завершены. В журнале можно улучшить результат любого из них.');
  }
  setOpText('endWaves',records.filter(Boolean).length+' / 10');
  setOpText('endWavesLabel','ЗАДАНИЙ ПРОЙДЕНО');
  setOpText('endObjects',String(records.reduce((sum,r)=>sum+marks(r),0))+' / 30');
  setOpText('endObjectsLabel','ЗВЁЗД КАМПАНИИ');
  setOpText('restartLabel','В ангар');
  $('opRetry').classList.toggle('hidden',win && !operation.replay);
  renderOpReport(true);
}
function updateOperationMenu() {
  const key=careerKey(), track=operationTracks[key];
  const modern=operation.format==='operations';
  $('campaignFormat').value=operation.format;
  setOpText('campaignName',modern?'Операции «Живая линия»':'Кампания «Тихий горизонт»');
  if(modern)setOpText('roleObjective',track.intro);
  const legacy=readStoredCheckpoint('rubezhCheckpoint',false);
  $('legacyContinue').classList.toggle('hidden',!legacy||!modern);
  refreshSaveButton();
  if(modern && readCheckpoint(key))$('startButton').children[0].textContent='Продолжить кампанию';
  else if(modern && careerBest(key).every(Boolean))$('startButton').children[0].textContent='Журнал операций';
}
function setCampaignFormat(format) {
  operation.format=format==='classic'?'classic':'operations';
  safeStore('rubezhCampaignFormat',operation.format);
  showHangarEquipment();
}
function nextDossierRound(key) {
  const cp=readOperationCheckpoint(key);
  if(cp)return cp.stage==='mission'?cp.round:Math.min(10,cp.round+1);
  const first=careerBest(key).findIndex(record=>!record);
  return first<0?10:first+1;
}
function showDossier(key=careerKey()) {
  if(S.phase!=='menu')return;
  operation.boardOpen=true;
  setMenuSettingsOpen(false);
  $('dossier').showModal?.();
  showDossierTrack(key);
  $('dossierClose').focus?.();
}
function closeDossier() {
  if(!operation.boardOpen)return;
  operation.boardOpen=false;
  if($('dossier').open)$('dossier').close();
  $('openDossier').focus?.();
}
function showDossierTrack(key) {
  if(!operationTracks[key])return;
  operation.boardKey=key;
  operation.boardRound=nextDossierRound(key);
  const track=operationTracks[key],records=careerBest(key),list=$('dossierList');
  list.innerHTML='';
  setOpText('dossierCount',records.filter(Boolean).length+' / 10');
  setOpText('dossierUnit',track.name);
  $('dossierImage').src=resources.hangarPictures[key==='mlrs'&&strikePreset==='ballistic'?'heavy':track.image];
  for(const [k,t] of Object.entries(operationTracks))$(t.tab).setAttribute('aria-pressed',String(k===key));
  track.missions.forEach((mission,i)=>{
    const button=document.createElement('button');
    const number=document.createElement('span'),title=document.createElement('strong'),score=document.createElement('small');
    number.textContent=pad(i+1);title.textContent=mission.title;
    score.textContent=records[i]?stars(records[i]):'';
    button.appendChild(number);button.appendChild(title);button.appendChild(score);
    button.setAttribute('aria-label','Задание '+(i+1)+'. '+mission.title+(records[i]?'. Звёзд '+marks(records[i]):''));
    button.addEventListener('click',()=>selectDossierPage(i+1));list.appendChild(button);
  });
  selectDossierPage(operation.boardRound);
}
function selectDossierPage(round) {
  const key=operation.boardKey,track=operationTracks[key],record=careerBest(key)[round-1],plan=track.missions[round-1];
  if(!plan)return;
  operation.boardRound=round;
  showAlbumEntry(key,round);
  Array.from($('dossierList').children).forEach((button,i)=>button.setAttribute('aria-pressed',String(i+1===round)));
  setOpText('dossierNumber','Задание '+pad(round)+' / 10');
  setOpText('dossierMission',plan.title);setOpText('dossierText',plan.brief);
  writeCriteria('dossierCriteria',opCriteria(key,round),record);
  const available=!!record || nextDossierRound(key)===round;
  $('dossierStart').disabled=!available;
  setOpText('dossierStart',record?'Переиграть':available?'К заданию':'Ещё не открыто');
  setOpText('dossierHint',record?'Лучший результат '+marks(record)+' / 3 · '+opTime(record.seconds):
    available?'Прогресс этой роли сохраняется отдельно.':'Откроется после задания '+pad(round-1)+'.');
}
function startFromDossier() {
  const key=operation.boardKey, round=operation.boardRound,completed=careerBest(key)[round-1];
  if(!operation.boardOpen || !completed&&round!==nextDossierRound(key))return;
  closeDossier();
  setCampaignFormat('operations');
  if(key==='quad'||key==='plane'){
    selectRole('fpv');saveDroneSettings({...droneSettings,type:key});
  }else selectRole(key);
  if(completed){startGame(false,round);return;}
  const saved=readOperationCheckpoint(key);
  startGame(!!saved);
  if(saved?.stage==='workshop' && S.phase==='shop' && S.round+1===round)advanceRound();
}
function bindOperations() {
  $('campaignFormat').addEventListener('change',()=>setCampaignFormat($('campaignFormat').value));
  $('legacyContinue').addEventListener('click',()=>{setCampaignFormat('classic');startGame(true);});
  $('openDossier').addEventListener('click',()=>showDossier());
  $('dossierClose').addEventListener('click',closeDossier);
  $('dossier').addEventListener('cancel',event=>{event.preventDefault();closeDossier();});
  $('dossier').addEventListener('close',()=>{operation.boardOpen=false;});
  for(const [key,track] of Object.entries(operationTracks))$(track.tab).addEventListener('click',()=>showDossierTrack(key));
  $('dossierStart').addEventListener('click',startFromDossier);
  $('opExpand').addEventListener('click',()=>{operation.expanded=!operation.expanded;refreshOperationPanel();});
  $('opAction').addEventListener('click',()=>operationCommand());
  $('opAlt').addEventListener('click',()=>operationCommand(true));
  $('opHangar').addEventListener('click',goMenu);
  $('opRetry').addEventListener('click',()=>{if(S.phase==='ended')operation.replay?startGame(false,S.round):startGame(true);});
}

// The menu and HUD stay at native CSS resolution; only the WebGL drawing buffer adapts.
const graphics={
  mode:['auto','quality','low'].includes(safeRead('rubezhGraphics'))?safeRead('rubezhGraphics'):'auto',
  step:0,bad:0,good:0,average:1/60,lastShadow:0
};
function sizeGameBuffer(){
  const dpr=Math.max(1,devicePixelRatio||1),low=graphics.mode==='low';
  const ceiling=Math.min(dpr,touch?1.35:1.75,Math.sqrt((touch?2400000:4200000)/Math.max(1,innerWidth*innerHeight)));
  const ratio=Math.max(.48,ceiling*(low?.69:graphics.mode==='quality'?1:[1,.88,.76,.66][graphics.step]));
  if(Math.abs((renderer.getPixelRatio?.()||0)-ratio)>.009)renderer.setPixelRatio(ratio);
  renderer.setSize(innerWidth,innerHeight);
}
function setGraphicsMode(value,save=true){
  graphics.mode=['quality','low'].includes(value)?value:'auto';
  graphics.step=0;graphics.bad=graphics.good=0;graphics.average=1/60;
  $('graphicsMode').value=graphics.mode;
  if(save)safeStore('rubezhGraphics',graphics.mode);
  sizeGameBuffer();
  renderer.shadowMap.needsUpdate=true;
}
function observeFrame(seconds,active){
  if(!active||seconds<=0||seconds>.17){graphics.bad=graphics.good=0;return;}
  if(graphics.mode!=='auto')return;
  graphics.average+=(seconds-graphics.average)*(1-Math.exp(-seconds/0.85));
  graphics.bad=graphics.average>.026?graphics.bad+seconds:0;
  graphics.good=graphics.average<.0185?graphics.good+seconds:0;
  let next=graphics.step;
  if(graphics.bad>1.15)next=Math.min(3,next+1);
  if(graphics.good>5.4)next=Math.max(0,next-1);
  if(next!==graphics.step){
    graphics.step=next;graphics.bad=graphics.good=0;sizeGameBuffer();
    // Also throttle shadows harder when quality drops
    if(next>0) renderer.shadowMap.autoUpdate=false;
  }
}
// Global quality factor used by effects (1 = full, lower = cheaper)
function qualityFactor(){
  if(graphics.mode==='low') return 0.55;
  if(graphics.mode==='quality') return 1;
  return [1,0.82,0.68,0.52][graphics.step]||0.7;
}
function updateShadowCadence(now){
  const reduced=graphics.mode==='low'||graphics.mode==='auto'&&graphics.step>0;
  renderer.shadowMap.autoUpdate=!reduced;
  if(reduced && now-graphics.lastShadow>=50) {
    renderer.shadowMap.needsUpdate=true;graphics.lastShadow=now;
  }
}

// Original PCM loops use the same mixer as the game; decoding never gates the first frame.
const fieldAudio={pending:new Set(),buffers:new Map(),loops:new Map(),refresh:0};
function readFieldSound(name) {
  if(!AudioFX.ctx||!AudioFX.enabled||!resources.soundFiles?.[name]||fieldAudio.pending.has(name)||fieldAudio.buffers.has(name))return;
  fieldAudio.pending.add(name);
  const ctx=AudioFX.ctx;
  fetch(resources.soundFiles[name]).then(response=>{
    if(!response.ok)throw Error(name);
    return response.arrayBuffer();
  }).then(bytes=>new Promise((ok,fail)=>ctx.decodeAudioData(bytes,ok,fail))).then(buffer=>{
    fieldAudio.buffers.set(name,buffer);
  }).catch(()=>fieldAudio.buffers.set(name,null)).finally(()=>fieldAudio.pending.delete(name));
}
function setLoopGain(name,level,pan) {
  const buffer=fieldAudio.buffers.get(name),ctx=AudioFX.ctx;
  let loop=fieldAudio.loops.get(name);
  if(!loop && level>.008){
    if(!buffer){readFieldSound(name);return;}
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    const stereo=ctx.createStereoPanner?.();
    source.buffer=buffer;source.loop=true;gain.gain.value=0;source.connect(gain);
    if(stereo){gain.connect(stereo);stereo.connect(AudioFX.master);}else gain.connect(AudioFX.master);
    source.start();
    loop={gain,stereo};fieldAudio.loops.set(name,loop);
  }
  if(loop){loop.gain.gain.setTargetAtTime(level,ctx.currentTime,.32);loop.stereo?.pan.setTargetAtTime(pan,ctx.currentTime,.30);}
}
function quietFieldAudio() {
  if(!AudioFX.ctx)return;
  for(const {gain} of fieldAudio.loops.values())gain.gain.setTargetAtTime(0,AudioFX.ctx.currentTime,.085);
  fieldAudio.refresh=0;
}
function fieldCue(name,level=.80) {
  const ctx=AudioFX.ctx,buffer=fieldAudio.buffers.get(name);
  if(!ctx||!AudioFX.enabled)return;
  if(!buffer){readFieldSound(name);return;}
  const source=ctx.createBufferSource(),gain=ctx.createGain();
  gain.gain.value=level;source.buffer=buffer;source.connect(gain);gain.connect(AudioFX.master);
  source.onended=()=>{source.disconnect();gain.disconnect();};source.start();
}
function updateFieldAudio(dt) {
  if(!AudioFX.ctx||!AudioFX.master)return;
  fieldAudio.refresh-=dt;if(fieldAudio.refresh>0)return;fieldAudio.refresh=.15;
  if(!AudioFX.enabled||document.hidden||!['playing','preflight','launching'].includes(S.phase)||strike.mapOpen){quietFieldAudio();fieldAudio.refresh=.25;return;}
  const x=S.position.x,z=S.position.z;
  let nearX=assets[1].origin.x,nearZ=assets[1].origin.z;
  if(isStrike()){nearX=16;nearZ=STRIKE_ORIGIN.z+12;}
  const dx=nearX-x,dz=nearZ-z,distance=Math.hypot(dx,dz);
  const fan=(isStrike()||!assets[1].destroyed)?Math.max(0,1-distance/245)**1.7:0;
  const pan=clamp((dx*Math.cos(S.yaw)-dz*Math.sin(S.yaw))/Math.max(18,distance),-.83,.83);
  const height=Math.max(0,S.position.y-terrainHeight(x,z));
  setLoopGain('works-fan',.76*fan,pan);
  setLoopGain('meadow-wind',(.34+.20*Math.min(1,height/45))*(env.weather==='rain'?.55:1),0);
  setLoopGain('roof-rain',env.weather==='rain'?.49*Math.max(.06,1-height/44):0,.16);
  for(const cue of ['dispatch-relay','cargo-latch','survey-shutter'])readFieldSound(cue);
}

// A field diary records the actual scene from the player's position. Motion and the mission clock
// pause for composition. Photos have their own store so they never displace campaign checkpoints.
const fieldCamera={active:false,returnToPause:false,lens:new THREE.PerspectiveCamera(),yaw:0,pitch:0,
  pointer:null,lastX:0,lastY:0,token:0,busy:false,notice:'',checkedAt:0,ready:false,dirty:true,revision:-1};
const framePoint=V(),photoDelta=V(),photoRay=new THREE.Ray(),photoIntersection=V();
const shotCache=new Map();
let shotDatabase;
function albumDB(){
  if(!shotDatabase)shotDatabase=new Promise(resolve=>{
    try{
      if(!window.indexedDB){resolve(null);return;}
      const open=window.indexedDB.open('rubezh-photos',1);
      open.onupgradeneeded=()=>open.result.createObjectStore('shots');
      open.onsuccess=()=>resolve(open.result);
      open.onblocked=open.onerror=()=>resolve(null);
    }catch{resolve(null);}
  });
  return shotDatabase;
}
async function readAlbumShot(id){
  if(shotCache.has(id))return shotCache.get(id);
  const db=await albumDB();if(!db)return null;
  return new Promise(resolve=>{
    try {
      const req=db.transaction('shots','readonly').objectStore('shots').get(id);
      req.onsuccess=()=>{const value=shotCache.get(id)||req.result||null;if(value)shotCache.set(id,value);resolve(value);};
      req.onerror=()=>resolve(null);
    }catch{resolve(null);}
  });
}
async function writeAlbumShot(id,shot){
  shotCache.set(id,shot);
  const db=await albumDB();if(!db)return false;
  return new Promise(resolve=>{
    try{
      const tx=db.transaction('shots','readwrite');
      tx.objectStore('shots').put(shot,id);tx.oncomplete=()=>resolve(true);
      tx.onabort=tx.onerror=()=>resolve(false);
    }catch{resolve(false);}
  });
}
function albumSubjectName(key,round){
  if(key==='aa')return districtOps[round-1].bus?'Рейсовый автобус':'Фургон дежурной бригады';
  if(key==='mlrs')return 'Выездная мастерская';
  if(key==='plane')return ['Пригородная электричка','Арочный мост','Водонапорная башня'][(round-1)%3];
  return quadFieldSites[quadOps[round-1].steps[0].site].name;
}
function albumSubject(){
  if(!operation.live)return null;
  const key=operation.key;
  const subject={name:albumSubjectName(key,S.round),point:framePoint,radius:3};
  if(key==='aa'&&districtScene&&districtRun){
    (districtRun.plan.bus?districtScene.bus:districtScene.van).getWorldPosition(framePoint);framePoint.y+=1.35;
  }else if(key==='mlrs'&&crewScene&&crewTrip){
    crewScene.van.getWorldPosition(framePoint);framePoint.y+=1.55;
  }else if(key==='quad'&&quadField){
    const site=quadField.sites.get(quadField.plan.steps[0].site);
    framePoint.copy(site.point);subject.radius=site.radius||3.3;
  }else if(key==='plane'&&airSet&&airRun){
    const index=(S.round-1)%3;
    if(index===0){airSet.train.getWorldPosition(framePoint);framePoint.y+=2.1;subject.radius=13;}
    if(index===1){airSet.landmarks[1].getWorldPosition(framePoint);framePoint.y+=16;subject.radius=28;}
    if(index===2){airSet.wind.getWorldPosition(framePoint);framePoint.y-=12;subject.radius=10;}
  }else return null;
  return subject;
}
function albumFrame(subject,checkCover=false){
  if(!subject)return {ready:false,line:'Сюжет появится во время задания'};
  const cam=fieldCamera.lens;
  cam.updateMatrixWorld(true);
  photoDelta.copy(subject.point).applyMatrix4(cam.matrixWorldInverse);
  const depth=-photoDelta.z;
  const distance=cam.position.distanceTo(subject.point);
  const size=subject.radius/Math.max(.001,depth*Math.tan(THREE.MathUtils.degToRad(cam.fov*.5)));
  if(distance>subject.radius*95)return {ready:false,line:'Подойдите ближе к месту съёмки'};
  photoDelta.copy(subject.point).project(cam);
  if(depth<=0 || Math.abs(photoDelta.x)>.45 || Math.abs(photoDelta.y)>.46)return {ready:false,line:'Поместите сюжет внутрь рамки'};
  if(size<.055)return {ready:false,line:'Увеличьте масштаб или подойдите ближе'};
  if(size>1.4)return {ready:false,line:'Уменьшите масштаб или отойдите дальше'};
  if(checkCover){
    photoRay.set(cam.position,photoDelta.subVectors(subject.point,cam.position).normalize());
    const blocks=opRunning('mlrs')?strikeCover:[...assets,...objectives];
    const blocked=box=>{
      if(!box||box.containsPoint(subject.point)||box.containsPoint(cam.position))return false;
      return !!photoRay.intersectBox(box,photoIntersection)&&cam.position.distanceTo(photoIntersection)<distance-subject.radius*.85;
    };
    if(blocks.some(o=>!o.destroyed&&blocked(o.coverBox)))return {ready:false,line:'Объект закрыт зданием'};
    if(opRunning('plane')&&settlementCover.some(zone=>Math.max(cam.position.z,subject.point.z)>=zone.minZ && Math.min(cam.position.z,subject.point.z)<=zone.maxZ && zone.buildings.some(blocked)))
      return {ready:false,line:'Объект закрыт зданием'};
    for(let i=1;i<12;i++){
      photoDelta.lerpVectors(cam.position,subject.point,i/12);
      if(photoDelta.y<terrainHeight(photoDelta.x,photoDelta.z)+.15)return {ready:false,line:'Объект за склоном'};
    }
  }
  return {ready:true,line:'Сюжет в кадре'};
}
function refreshFieldFrame(){
  const subject=albumSubject(),state=albumFrame(subject,true);
  fieldCamera.ready=state.ready;
  $('fieldPhoto').dataset.ready=String(state.ready);
  $('fieldShoot').disabled=!state.ready||fieldCamera.busy;
  setOpText('photoSubject',subject?.name||'Фотодневник');
  setOpText('photoStatus',fieldCamera.notice||state.line);
  setOpText('photoZoomValue',String(Math.round(70/fieldCamera.lens.fov*10)/10).replace('.',',')+'×');
}
function showFieldPhoto(){
  if(!operation.live||strike.mapOpen||!['playing','paused'].includes(S.phase)||fieldCamera.active)return;
  fieldCamera.returnToPause=S.phase==='paused';
  if(!fieldCamera.returnToPause)pauseGame();
  if(pausedPhase!=='playing')return;
  const photo=fieldCamera,cam=photo.lens;
  cam.position.copy(camera.getWorldPosition(photoDelta));cam.quaternion.copy(camera.getWorldQuaternion(new THREE.Quaternion()));
  const angles=new THREE.Euler().setFromQuaternion(cam.quaternion,'YXZ');
  photo.yaw=angles.y;photo.pitch=angles.x;cam.rotation.set(photo.pitch,photo.yaw,0,'YXZ');
  cam.aspect=innerWidth/innerHeight;cam.near=camera.near;cam.far=camera.far;cam.fov=60;cam.updateProjectionMatrix();
  photo.active=true;photo.dirty=true;photo.checkedAt=0;photo.notice='';photo.pointer=null;photo.busy=false;photo.token++;
  document.documentElement.classList.add('photo-mode');
  $('fieldPhoto').classList.remove('hidden');
  refreshFieldFrame();$('photoClose').focus?.();
}
function closeFieldPhoto(){
  if(!fieldCamera.active)return;
  const resume=!fieldCamera.returnToPause;
  fieldCamera.active=false;fieldCamera.pointer=null;fieldCamera.token++;
  $('fieldPhoto').classList.add('hidden');document.documentElement.classList.remove('photo-mode');
  if(resume)resumeGame();else $('photoOpen').focus?.();
}
function turnFieldPhoto(dx,dy){
  fieldCamera.yaw-=dx;fieldCamera.pitch=clamp(fieldCamera.pitch-dy,-1.48,1.48);
  fieldCamera.lens.rotation.set(fieldCamera.pitch,fieldCamera.yaw,0,'YXZ');
  fieldCamera.dirty=true;fieldCamera.notice='';refreshFieldFrame();
}
function zoomFieldPhoto(change){
  const cam=fieldCamera.lens;cam.fov=clamp(cam.fov+change,19,78);cam.updateProjectionMatrix();
  fieldCamera.dirty=true;fieldCamera.notice='';refreshFieldFrame();
}
function renderFieldPhoto(now,force=false){
  const cam=fieldCamera.lens,aspect=innerWidth/Math.max(innerHeight,1);
  if(force || fieldCamera.dirty || fieldCamera.revision!==surfaceRevision || cam.aspect!==aspect){
    cam.aspect=aspect;cam.updateProjectionMatrix();
    const wasRig=weaponRig.visible;weaponRig.visible=false;
    try{renderer.render(scene,cam);}finally{weaponRig.visible=wasRig;}
    fieldCamera.revision=surfaceRevision;fieldCamera.dirty=false;
  }
  if(now-fieldCamera.checkedAt>180){refreshFieldFrame();fieldCamera.checkedAt=now;}
}
async function takeFieldPhoto(){
  const photo=fieldCamera;
  if(!photo.active||photo.busy)return false;
  const subject=albumSubject(),state=albumFrame(subject,true);
  if(!state.ready){photo.notice=state.line;refreshFieldFrame();return false;}
  const token=photo.token;photo.busy=true;refreshFieldFrame();
  try{
    renderFieldPhoto(performance.now(),true);
    const screen=renderer.domElement||canvas;
    const scale=Math.min(1,960/Math.max(1,screen.width,screen.height));
    const sheet=document.createElement('canvas');
    sheet.width=Math.max(1,Math.round(screen.width*scale));sheet.height=Math.max(1,Math.round(screen.height*scale));
    sheet.getContext('2d').drawImage(screen,0,0,sheet.width,sheet.height);
    const image=sheet.toDataURL('image/jpeg',.83);
    if(!image.startsWith('data:image/jpeg'))throw Error('capture');
    const id=operation.key+'/'+S.round;
    fieldCue('survey-shutter');
    const saved=await writeAlbumShot(id,{image,caption:subject.name});
    if(token===photo.token)photo.notice=saved?'Снимок сохранён в журнале':'Снимок доступен в журнале до закрытия игры';
    return true;
  }catch{if(token===photo.token)photo.notice='Кадр не сохранился. Попробуйте ещё раз.';return false;}
  finally{if(token===photo.token){photo.busy=false;refreshFieldFrame();}}
}
function showAlbumEntry(key,round){
  const id=key+'/'+round,track=operationTracks[key];
  $('dossierImage').src=resources.hangarPictures[key==='mlrs'&&strikePreset==='ballistic'?'heavy':track.image];
  $('dossierImage').alt='';
  setOpText('dossierPhotoNote','Сюжет для фотодневника · '+albumSubjectName(key,round)+'. Камера открывается в паузе.');
  readAlbumShot(id).then(shot=>{
    if(!shot || !operation.boardOpen || operation.boardKey!==key || operation.boardRound!==round)return;
    $('dossierImage').src=shot.image;$('dossierImage').alt=shot.caption;
    setOpText('dossierPhotoNote','Ваш кадр · '+shot.caption);
  });
}
function fieldPhotoKey(e){
  if(fieldCamera.active){
    if(e.code==='Tab')return false;
    const commands={Escape:closeFieldPhoto,KeyP:closeFieldPhoto,Space:takeFieldPhoto,Equal:()=>zoomFieldPhoto(-5),
      Minus:()=>zoomFieldPhoto(5),ArrowLeft:()=>turnFieldPhoto(-.05,0),ArrowRight:()=>turnFieldPhoto(.05,0),
      ArrowUp:()=>turnFieldPhoto(0,-.042),ArrowDown:()=>turnFieldPhoto(0,.042)};
    const action=commands[e.code];if(action){e.preventDefault();if(!e.repeat||e.code.startsWith('Arrow'))action();}
    return true;
  }
  if(e.code==='KeyP'&&!e.repeat&&operation.live&&['playing','paused'].includes(S.phase)&&!strike.mapOpen){e.preventDefault();showFieldPhoto();return true;}
  return false;
}
function bindFieldPhoto(){
  $('photoOpen').addEventListener('click',showFieldPhoto);$('photoClose').addEventListener('click',closeFieldPhoto);
  $('fieldShoot').addEventListener('click',takeFieldPhoto);
  $('photoNear').addEventListener('click',()=>zoomFieldPhoto(-8));$('photoWide').addEventListener('click',()=>zoomFieldPhoto(8));
  const look=$('photoLook');
  look.addEventListener('pointerdown',e=>{
    if(fieldCamera.pointer!==null)return;
    fieldCamera.pointer=e.pointerId;fieldCamera.lastX=e.clientX;fieldCamera.lastY=e.clientY;look.setPointerCapture(e.pointerId);
  });
  look.addEventListener('pointermove',e=>{
    if(fieldCamera.pointer!==e.pointerId)return;
    const dx=e.clientX-fieldCamera.lastX,dy=e.clientY-fieldCamera.lastY;fieldCamera.lastX=e.clientX;fieldCamera.lastY=e.clientY;
    const sensitivity=fieldCamera.lens.fov*.000068;
    turnFieldPhoto(dx*sensitivity,dy*sensitivity);
  });
  for(const type of ['pointerup','pointercancel','lostpointercapture'])look.addEventListener(type,e=>{if(fieldCamera.pointer===e.pointerId)fieldCamera.pointer=null;});
  look.addEventListener('wheel',e=>{e.preventDefault();zoomFieldPhoto(Math.sign(e.deltaY)*4);},{passive:false});
}

function applyEnvironment(conditions){
 env.time=conditions?.time||$('timeSelect').value;env.weather=conditions?.weather||$('weatherSelect').value;env.season=$('seasonSelect').value;env.wind=env.weather==='rain'?9:env.weather==='fog'?1:3;
 const night=env.time==='night',day=env.time==='day',rain=env.weather==='rain',fog=env.weather==='fog',winter=env.season==='winter';
 updateArtLighting(night,env.season);
 groundUniforms.uWaterColor.value.set(night?0x264450:rain?0x496367:0x486f74);
 groundUniforms.uSeasonColor.value.set(winter?0xcbd3c3:env.season==='summer'?0xbacc9d:0xd8ceaf);
 groundUniforms.uRain.value=rain?1:0;
 groundUniforms.uSnow.value=winter?1:0;
 setAtmosphere(night,day,rain,fog,winter);
 roadMat.roughness=rain?.44:.90;
 const visibility=fog?160:rain?300:night?250:650;$('conditionNote').innerHTML=`Видимость ${visibility} м.<br>Ветер западный, ${env.wind} м/с.`;
 if(!conditions?.time&&!conditions?.weather)safeStore('rubezhEnvironment',JSON.stringify(env));
}
const spec={
 loiter:{name:'БПЛА «ГЕРАНЬ»',hp:90,speed:8.5,reward:180,radius:2.5,damage:29},
 cruise:{name:'КРЫЛАТАЯ РАКЕТА',hp:130,speed:18,reward:290,radius:2.3,damage:48},
 fpv:{name:'FPV-ДРОН',hp:55,speed:10,reward:140,radius:1.7,damage:18},
 rocket:{name:'СНАРЯД РСЗО',hp:75,speed:25,reward:220,radius:1.8,damage:26}
};
function makeWavePlan(round,role,random=Math.random){if(role==='fpv'||role==='mlrs')return [];const n=4+round*2;return Array.from({length:n},(_,i)=>{const p=random();return round<3?(p<.72?'loiter':'fpv'):p<.44?'loiter':p<.73?'fpv':'cruise';});}
function weaponStats(){const p=S.upgrades.power,s=S.upgrades.service,a=S.upgrades.armor;
 S.maxAmmo=isPlane()||isStrike()?0:S.role==='fpv'?4+Math.floor(s/2)*2:(S.role==='mog'?70:48)+s*16+S.upgrades.evolve*24;
 S.reloadTime=S.role==='fpv'?Math.max(1.7,4-s*.5):Math.max(1.1,(S.role==='mog'?4:3.2)-s*.45);
 S.damage=(S.role==='mog'?26:35)*(1+p*.3)*(1+S.upgrades.evolve*.35);
 S.fireInterval=S.role==='mog'?Math.max(.065,.09-S.upgrades.evolve*.005):S.upgrades.evolve?Math.max(.06,.09-S.upgrades.evolve*.007):.115;S.maxPlayerHp=100+a*35;
 S.playerHp=Math.min(S.playerHp,S.maxPlayerHp);S.ammo=Math.min(S.ammo,S.maxAmmo);S.ammoDirty=true;
}
function clearCombat(){clearStrikeCombat();clearRouteHelicopters();for(const m of [...hostileMissiles])removeHostileMissile(m);$('pvoAlert').classList.add('hidden');for(const d of [...supports])removeSupport(d);for(const e of [...enemies])removeEnemy(e);for(const b of bullets){b.active=false;b.mesh.visible=false;}for(const m of guided){scene.remove(m.mesh);m.mesh.traverse(disposeModelPart);}guided.length=0;for(const b of bombs){scene.remove(b.mesh);}bombs.length=0;input.fire=false;input.keys.clear();input.stick.x=input.stick.y=0;input.lift=0;}
function restoreStructures(){for(const a of [...assets,...objectives,...defenders,...strikeStructures]){a.hp=a.maxHp;a.destroyed=false;a.fireTimer=0;if(a.baseScale)a.model.scale.copy(a.baseScale);else a.model.scale.set(1,1,1);a.model.rotation.set(0,0,0);a.root.traverse(m=>{if(m.isMesh&&m.userData.burnOriginal){m.material=m.userData.burnOriginal;delete m.userData.burnOriginal;}});}}
function refreshSaveButton() {
  $('continueButton').classList.toggle('hidden',operation.format!=='classic'||!readCheckpoint());
}
function readStoredCheckpoint(key,modern) {
  const d=storedJSON(key);
  if(!d||d.version!==1||!['aa','mog','fpv','mlrs'].includes(d.role)||
    !Number.isInteger(d.round)||d.round<1||d.round>(modern?10:9)||
    !Array.isArray(d.assets)||d.assets.length!==assets.length||
    !Array.isArray(d.objectives)||d.objectives.length!==objectives.length)return null;
  if(modern && (d.campaign!=='operations'||!['workshop','mission'].includes(d.stage)))return null;
  return d;
}
function readOperationCheckpoint(key) {
  const saved=readStoredCheckpoint(opSaveKey(key),true);
  return saved && saved.role!=='mog' && careerKey(saved.role,saved.drone?.type)===key?saved:null;
}
function readCheckpoint(key=careerKey()) {
  return operation.format==='classic'?readStoredCheckpoint('rubezhCheckpoint',false):readOperationCheckpoint(key);
}
function checkpoint(stage='workshop') {
  const modern=S.campaign==='operations';
  if(modern?operation.replay:S.round>=10)return;
  const d={version:1,role:S.role,round:S.round,kills:S.kills,money:S.money,upgrades:S.upgrades,
    playerHp:S.playerHp,assets:assets.map(a=>a.hp),objectives:objectives.map(a=>a.hp),
    defenders:defenders.map(a=>a.hp),roundKills:S.roundKills,roundEarned:S.roundEarned,
    supportStock:S.supportStock,missileStock:S.missileStock,
    drone:{type:S.droneType,difficulty:S.droneDifficulty,view:S.droneView},env:{...env}};
  if(isStrike())d.strike=saveStrike();
  if(modern)Object.assign(d,{campaign:'operations',stage,result:stage==='workshop'?operation.result:null});
  safeStore(modern?opSaveKey(operation.key):'rubezhCheckpoint',JSON.stringify(d));
}
function startGame(saved = false, replayRound = 0) {
  closeEquipmentViewer();
  const data = saved ? readCheckpoint() : null;
  if (data) S.role = data.role;
  const settings = data ? normalizeDroneSettings(data.drone) : droneSettings;
  S.droneType = settings.type;
  S.droneDifficulty = settings.difficulty;
  S.droneView = droneSettings.view;
  setupOperationRun(replayRound);
  resetTouchControls();
  setIntelOpen(false);
  setMenuSettingsOpen(false);
  clearCombat();
  resetStrikeDamage();
  applyDroneArmor();
  restoreStructures();
  clearTransientEffects();
  flight.target = null;
  flight.impacted = false;
  flight.pendingSupport = 0;
  launch.active = false;
  chaseReady = false;
  S.activeObjectives = [];
  S.round = data?.round ?? (replayRound || 1);
  S.kills = data?.kills ?? 0;
  S.money = data?.money ?? (600 + (replayRound ? 250 * (replayRound-1) : 0));
  S.upgrades = {power:0, service:0, armor:0, radar:0, evolve:0, uav:0, drive:0, ...data?.upgrades};
  S.supportStock = clamp(Number(data?.supportStock) || 0, 0, 1 + S.upgrades.uav);
  S.missileStock = clamp(Number(data?.missileStock) || 0, 0, 8);
  S.supportSerial = 0;
  S.shopTab = 'upgrades';
  S.playerHp = data?.playerHp ?? 100;
  S.shake = 0;
  S.roundEnding = 0;
  S.ended = false;
  S.clock = 0;
  S.hitUntil = -Infinity;
  $('hitMessage').classList.remove('show');
  S.roundKills = data?.roundKills ?? 0;
  S.roundEarned = data?.roundEarned ?? 0;
  if (isStrike()) loadStrike(data?.strike);
  if (data) {
    for (const [structures, savedHp] of [[assets,data.assets],[objectives,data.objectives],[defenders,data.defenders]]) {
      if (!Array.isArray(savedHp)) continue;
      for (let index = 0; index < Math.min(structures.length, savedHp.length); index++) {
        const structure = structures[index];
        const hp = Number(savedHp[index]);
        if (!Number.isFinite(hp)) continue;
        structure.hp = clamp(hp, 0, structure.maxHp);
        if (structure.hp === 0) destroyStructure(structure, true);
      }
    }
    if (data.env) {
      $('timeSelect').value = data.env.time;
      $('weatherSelect').value = data.env.weather;
      $('seasonSelect').value = data.env.season;
      applyEnvironment();
    }
    if (S.role === 'fpv') {
      S.activeObjectives = targetsForDroneRound(S.round);
      const lastTarget = S.activeObjectives[0];
      S.position.set(lastTarget.origin.x, 38, lastTarget.origin.z + 90);
      S.yaw = 0;
      S.pitch = -.19;
    }
  }
  resetDefenses();
  weaponStats();
  S.playerHp = clamp(S.playerHp, 25, S.maxPlayerHp);
  setWeaponModel();
  weaponRig.visible = !isStrike();
  staticTurret.visible = S.role !== 'aa';
  pickup.visible = S.role === 'mog';
  sandbags.visible = S.role !== 'fpv';
  decorative.forEach(d => d.visible = false);
  for (const id of ['menu','ending','pause']) $(id).classList.add('hidden');
  $('hud').classList.remove('hidden');
  $('mobileControls').classList.toggle('hidden', !touch);
  $('mobileControls').classList.toggle('touch', touch);
  configureFlightHUD();
  AudioFX.init();
  if (data && (S.campaign==='classic' || data.stage==='workshop')) {
    S.phase='shop';
    if(S.campaign==='operations') {
      if(operation.key==='aa')startOperationRound();
      operation.result=data.result||null;
    }
    showWorkshop(true);
    updateLaunchPanel();
  }
  else {
    if(!data && S.campaign==='classic')safeStore('rubezhCheckpoint', '');
    startWave();
    capturePointer();
  }
}
function spawnEnemy(type,extra=false){if(S.role==='fpv'||isStrike())return null;if(type==='rocket')return spawnRocket();const data=spec[type],model=makeDrone(type);const scale=type==='fpv'?1.45:1.35;model.scale.setScalar(scale);let start,target;
 {const alive=assets.filter(a=>!a.destroyed);if(!alive.length)return;target=alive[Math.floor(Math.random()*alive.length)];const side=Math.random()<.25?rnd(-1,1)*145:rnd(-110,110);start=V(side,type==='fpv'?rnd(12,24):type==='cruise'?rnd(32,48):rnd(37,64),rnd(-230,-180));}
 model.position.copy(start);scene.add(model);const e={type,model,hp:data.hp+(S.round>6?20:0),maxHp:data.hp+(S.round>6?20:0),speed:data.speed*(1+S.round*.035),reward:data.reward,radius:data.radius,damage:data.damage,target,seed:rnd(0,TAU),age:0,attackCd:rnd(3,6),near:false,extra};enemies.push(e);
 if(type==='cruise'){
   model.quaternion.setFromUnitVectors(missileForward,target.origin.clone().sub(start).normalize());
   igniteRocketMotor(model,'cruise');
 }
 return e;
}
function removeEnemy(e){const i=enemies.indexOf(e);if(i!==-1)enemies.splice(i,1);scene.remove(e.model);e.model.traverse(disposeModelPart);}
function pulseLight(p,power=150,duration=.1,glowSize=0,tint=null){
  const flash=flashLights.find(light=>light.life<=0)||flashLights.reduce((f,light)=>light.life<f.life?light:f);
  flash.l.position.copy(p);
  flash.l.color.setHex(tint??0xffb066);
  flash.power=power;
  flash.life=flash.duration=duration;
  flash.glowSize=glowSize;
  flash.glow.visible=glowSize>0;
  flash.l.intensity=power;
  if(flash.glow.visible){
    flash.glow.position.copy(p);
    flash.glow.material.color.setHex(tint??0xffb16e);
    flash.glow.material.opacity=.82;
    flash.glow.scale.setScalar(glowSize);
  }else if(power>=500&&duration>.09){
    writeParticle(3,p.x,p.y,p.z,0,.75,0,.9,.14,1.38,1.09,.89);
  }
}
// One volume texture and one shader serve every motor, including the rear-facing chase view.
function combustionNoise() {
  const side = 32;
  const voxels = new Uint8Array(side ** 3);
  let seed = 739321;
  for (let i=0; i<voxels.length; i++) {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    voxels[i] = seed >>> 24;
  }
  const volume = new THREE.Data3DTexture(voxels,side,side,side);
  volume.format = THREE.RedFormat;
  volume.minFilter = volume.magFilter = THREE.LinearFilter;
  volume.wrapS = volume.wrapT = volume.wrapR = THREE.RepeatWrapping;
  volume.unpackAlignment = 1;
  volume.needsUpdate = true;
  return volume;
}

const plumeGeometry = new THREE.BoxGeometry(2,2,1);
plumeGeometry.translate(0,0,.5);
sharedFieldGeometry.add(plumeGeometry);
const plumeMaterial = new THREE.ShaderMaterial({
  name:'Горящая струя', transparent:true, depthWrite:false, side:THREE.BackSide, fog:true,
  uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), noiseVolume:{value:combustionNoise()}, flowTime:{value:0}},
  vertexShader:`
    #include <fog_pars_vertex>
    varying vec3 vSurface,vEye;
    void main() {
      vSurface=position;
      vEye=(inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz;
      vec4 mvPosition=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader:`
    #include <fog_pars_fragment>
    uniform highp sampler3D noiseVolume;
    uniform float flowTime;
    varying vec3 vSurface,vEye;
    void main() {
      vec3 dir=normalize(vSurface-vEye);
      vec3 reciprocal=(step(vec3(0.),dir)*2.-1.)/max(abs(dir),vec3(.00001));
      vec3 a=(vec3(-1.,-1.,0.)-vEye)*reciprocal;
      vec3 b=(vec3( 1., 1.,1.)-vEye)*reciprocal;
      vec3 nearFace=min(a,b),farFace=max(a,b);
      float first=max(0.,max(nearFace.x,max(nearFace.y,nearFace.z)));
      float last=min(farFace.x,min(farFace.y,farFace.z));
      if(last<=first)discard;
      const int steps=${touch ? 14 : 19};
      float dt=(last-first)/float(steps);
      vec3 p=vEye+dir*(first+.5*dt);
      vec3 light=vec3(0.);
      float coverage=0.;
      for(int i=0;i<steps;i++){
        float z=clamp(p.z,0.,1.);
        vec3 coords=vec3(p.xy*.083,z*.36-flowTime*.79);
        float swirl=texture(noiseVolume,coords).r;
        float eddy=texture(noiseVolume,coords*2.18+vec3(.13,.57,.39+flowTime*.43)).r;
        vec2 bend=vec2(sin(z*11.-flowTime*10.),sin(z*14.+flowTime*8.3));
        vec2 axis=bend*(.025+.135*z)*smoothstep(.01,.66,z);
        float radius=mix(.23,.70,smoothstep(0.,.23,z))*(1.-z*.67);
        radius*=.78+.47*swirl;
        float radial=length(p.xy-axis)/radius;
        float body=1.-smoothstep(.32,1.12,radial+(.5-eddy)*.40);
        float tip=1.-smoothstep(.52,1.03,z+(.50-swirl)*.29);
        float core=(1.-smoothstep(.06,.64,radial+(.5-swirl)*.43))*(1.-smoothstep(.29,.83,z));
        float tongue=smoothstep(.30,.81,.57*swirl+.43*eddy);
        vec3 color=mix(vec3(1.32,.075,.012),vec3(4.5,.86,.075),tongue);
        color=mix(color,vec3(8.,4.3,1.55),core);
        float opacity=1.-exp(-dt*6.0*body*tip*(.26+1.04*tongue+.43*core));
        light+=(1.-coverage)*opacity*color;
        coverage+=(1.-coverage)*opacity;
        p+=dir*dt;
      }
      if(coverage<.012)discard;
      gl_FragColor=vec4(light/coverage,coverage);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`
});

// The dimensions describe the art in its own local space. Weapon timing is handled by the game.
const motorArt = {
  salvo:     {nozzle:2.00, width:.68, length:4.0, wake:1.05, ignition:1.05},
  ballistic: {nozzle:2.00, width:.71, length:4.7, wake:1.35, ignition:1.55},
  rocket:    {nozzle:2.00, width:.64, length:4.1, wake:1.00, ignition:1.15},
  counter:   {nozzle:2.00, width:.73, length:4.6, wake:1.00, ignition:.78},
  hostile:   {nozzle:1.19, width:.45, length:2.9, wake:.84, ignition:.77},
  guided:    {nozzle:.94,  width:.43, length:2.8, wake:.75, ignition:.74},
  cruise:    {nozzle:2.68, width:.39, length:1.9, wake:.58, ignition:0}
};
const missileForward = V(0,0,-1);
const motorBack = V(), motorTail = V(), motorWake = V(), motorSample = V(), departurePoint = V();
const departureDirection = V();

function motorSurge(motor, stage) {
  const {port,back,style} = motor;
  const power=style.ignition, strength=power*(stage===0?1:stage===1?.76:.53);
  if (stage===0) pulseLight(port,1600*power,.23*power,5.2*power,0xffce93);
  // Successive knots vent from the pad while the projectile has already cleared it.
  const count=Math.ceil((touch?6:9)*strength);
  for(let i=0; i<count; i++) {
    const spread=(.2+stage*.24)*strength, push=rnd(5,11)*strength;
    const x=port.x+back.x*(.32+stage*.45)+rnd(-spread,spread);
    const y=port.y+back.y*(.32+stage*.45)+rnd(-spread,spread);
    const z=port.z+back.z*(.32+stage*.45)+rnd(-spread,spread);
    const vx=back.x*push+rnd(-2.3,2.3), vy=back.y*push+rnd(.8,2.9), vz=back.z*push+rnd(-2.3,2.3);
    if (stage<2 && i<Math.ceil(count*.45)) {
      writeParticle(3,x,y,z,vx,vy,vz,rnd(.94,2.15)*strength,rnd(.13,.30),1.9,1.25,.84);
    } else {
      const shade=rnd(.78,1.1);
      writeParticle(1,x,y,z,vx,Math.max(-.7,vy),vz,rnd(2.3,4.0)*power,rnd(1.25,2.65),shade,shade*.96,shade*.90);
    }
  }
  const floor=isStrike()?strikeFloor(port.x,port.z):terrainHeight(port.x,port.z);
  const gap=port.y-floor;
  if (gap>6.5) return;
  for(let i=0; i<Math.ceil((touch?5:8)*strength); i++) {
    const angle=rnd(0,TAU), speed=rnd(2.8,6.6)*power, offset=(.55+stage*.7)*power;
    const x=port.x+back.x*(.8+stage*.6)+Math.cos(angle)*offset;
    const z=port.z+back.z*(.8+stage*.6)+Math.sin(angle)*offset;
    const shade=rnd(.67,.95);
    writeParticle(2,x,floor+.14,z,back.x*2.8+Math.cos(angle)*speed,rnd(.28,.9),
      back.z*2.8+Math.sin(angle)*speed,rnd(2.1,4)*power,rnd(1.15,2.8),shade,shade*.88,shade*.74);
  }
}

function igniteRocketMotor(model, kind, port = null) {
  const style=motorArt[kind];
  const plume=new THREE.Mesh(plumeGeometry,plumeMaterial);
  plume.name='Факел двигателя';
  plume.position.z=style.nozzle;
  plume.scale.set(style.width,style.width,style.length*(port?.48:1));
  plume.renderOrder=1;
  model.add(plume);
  const motor={style,plume,age:0,seed:rnd(0,31),carry:0,stage:0,port:port?.clone(),
    back:V(0,0,1).applyQuaternion(model.quaternion),previous:V()};
  model.userData.motor=motor;
  plume.onBeforeRender=()=>{
    plumeMaterial.uniforms.flowTime.value=motor.age+motor.seed;
    plumeMaterial.uniformsNeedUpdate=true;
  };
  model.localToWorld(motor.previous.set(0,0,style.nozzle+plume.scale.z*.65));
  if(port) motorSurge(motor,0);
  return motor;
}

function updateRocketMotor(model,dt) {
  const motor=model.userData.motor;
  if (!motor || dt<=0) return;
  const {style,plume}=motor;
  motor.age+=dt;
  if (motor.port) {
    if (motor.stage===0 && motor.age>=.095) {motor.stage=1; motorSurge(motor,1);}
    if (motor.stage===1 && motor.age>=.22) {motor.stage=2; motorSurge(motor,2);}
  }
  const t=motor.seed+motor.age;
  const swell=motor.port ? .48+.52*THREE.MathUtils.smoothstep(motor.age,0,.18) : 1;
  const flicker=1+.105*Math.sin(t*23)+.07*Math.sin(t*42.3+.9);
  plume.scale.set(style.width*(1.03+.06*Math.sin(t*18)),style.width*(1.02+.045*Math.sin(t*25+.8)),
    style.length*swell*flicker);
  motorBack.set(0,0,1).applyQuaternion(model.quaternion);
  model.localToWorld(motorTail.set(0,0,style.nozzle+plume.scale.z*.70));
  const travel=motor.previous.distanceTo(motorTail);
  const worldSize=style.wake*model.scale.z;
  const spacing=Math.max(.72,worldSize*(touch?1.64:1.26));
  const run=motor.carry+travel;
  const knots=Math.floor(run/spacing);
  const count=Math.min(touch?4:6,knots);
  if(count) {
    motorWake.copy(motorTail).sub(motor.previous);
    for(let i=0;i<count;i++){
      // Evenly cover the distance travelled between frames, including fast and low-FPS shots.
      const slot=Math.floor(i*knots/count)+1;
      const fraction=clamp((slot*spacing-motor.carry)/Math.max(.001,travel),0,1);
      motorSample.copy(motor.previous).addScaledVector(motorWake,fraction);
      const spread=.15*worldSize, drift=rnd(1.2,3.1);
      const shade=rnd(.76,1.07), spark=(slot+Math.floor(t*8))%4===0;
      if (spark && style.ignition>0) {
        writeParticle(3,motorSample.x,motorSample.y,motorSample.z,
          motorBack.x*drift,motorBack.y*drift+.3,motorBack.z*drift,.43*worldSize,rnd(.09,.17),1.72,1.1,.68);
      }
      writeParticle(1,motorSample.x+rnd(-spread,spread),motorSample.y+rnd(-spread,spread),motorSample.z+rnd(-spread,spread),
        motorBack.x*drift+env.wind*.13,motorBack.y*drift+rnd(.28,.92),motorBack.z*drift,
        rnd(1.12,1.62)*worldSize,rnd(1.0,1.9),shade,shade*.99,shade*.95);
    }
  }
  motor.carry=run%spacing;
  motor.previous.copy(motorTail);
}

function placeRocketInPort(model,port,pivot) {
  pivot.getWorldQuaternion(model.quaternion);
  const forward=missileForward.clone().applyQuaternion(model.quaternion);
  const departure={port:port.clone(),forward,inset:model.scale.z*1.7};
  model.position.copy(port).addScaledVector(forward,-departure.inset);
  return departure;
}

function poseDepartingRocket(model,departure,age,forward) {
  // The first camera beat lets the nose and tail clear the launcher. The authored flight path resumes exactly.
  if(departure && age<.60) {
    const blend=THREE.MathUtils.smootherstep(age,.12,.60);
    departurePoint.copy(departure.port).addScaledVector(departure.forward,-departure.inset+age*age*74);
    model.position.lerp(departurePoint,1-blend);
    departureDirection.copy(forward).lerp(departure.forward,1-blend).normalize();
    model.quaternion.setFromUnitVectors(missileForward,departureDirection);
  } else model.quaternion.setFromUnitVectors(missileForward,forward);
}

function spawnRocket(){
 if(S.role==='fpv'||isStrike())return null;
 const alive=assets.filter(a=>!a.destroyed);
 if(!alive.length)return null;
 const target=alive[Math.floor(Math.random()*alive.length)],data=spec.rocket,model=makeDrone('rocket');
 model.scale.setScalar(1.6);
 const start=mlrsLauncher.position.clone().add(V(rnd(-1,1),5,rnd(-1,1)));
 scene.add(model);
 const pivot=mlrsLauncher.userData.slots.pitch;
 const port=pivot.localToWorld(V(S.salvoRemaining%2?.32:-.32,.34,-2.35));
 const departure=placeRocketInPort(model,port,pivot);
 const hp=data.hp+(S.round>6?20:0);
 const e={type:'rocket',model,hp,maxHp:hp,speed:data.speed,reward:data.reward,radius:data.radius,damage:data.damage,
   target,seed:rnd(0,TAU),age:0,attackCd:0,extra:true,departure,velocity:V(),
   ballistic:{start,end:target.origin.clone().setY(3),duration:rnd(12,15),height:rnd(70,92)}};
 enemies.push(e);
 igniteRocketMotor(model,'rocket',port);
 AudioFX.burst(.32,.2,1000);
 return e;
}
function updateSalvo(dt){if(isStrike()||S.role==='fpv'||S.round<3)return;if(!S.salvoDone&&S.waveClock>=S.salvoAt){S.salvoDone=true;S.salvoRemaining=3+Math.floor(S.round/2);S.salvoCd=0;banner('ЗАЛП РСЗО',`${S.salvoRemaining} реактивных снарядов · баллистические траектории · срочный перехват`,7);toast('РСЗО: следите за красными отметками и огненными шлейфами в небе.',6);}
 if(S.salvoRemaining>0){S.salvoCd-=dt;if(S.salvoCd<=0){spawnRocket();S.salvoRemaining--;S.salvoCd=.55;}}
}
function spawnSupport(slot=0){const model=makeDrone('support');model.scale.setScalar(1.65);model.position.copy(S.position).add(V((slot%2?1:-1)*(13+slot*5),10+slot*2,-18));scene.add(model);const level=S.upgrades.uav,d={id:++S.supportSerial,model,hp:90+level*20,maxHp:90+level*20,life:44+level*6,ammo:S.role==='fpv'?3+Math.floor(level/2):15+level*3,shotCd:.8+slot*.3,phase:slot*1.6,target:null};supports.push(d);return d;}
function removeSupport(d,reason=''){const i=supports.indexOf(d);if(i<0)return;supports.splice(i,1);scene.remove(d.model);d.model.traverse(disposeModelPart);if(reason)toast(`БПЛА ${pad(d.id)} · ${reason}`,3.2);}
function hurtSupport(d,damage){if(!supports.includes(d))return;d.hp-=damage;emit(d.model.position,6,0,.25);if(d.hp<=0){explodeDrone(d.model.position,null,.9);removeSupport(d,'аппарат потерян');}}
function supportBullet(d,e){const b=bullets.find(b=>!b.active);if(!b)return false;const p=d.model.position,travel=p.distanceTo(e.model.position)/420,aim=e.model.position.clone().addScaledVector(e.velocity||V(),travel),dir=aim.sub(p).normalize();b.active=true;b.owner='support';b.damage=28*(1+S.upgrades.uav*.2);b.mesh.material=supportBulletMat;b.mesh.visible=true;b.pos.copy(p).addScaledVector(dir,1.3);b.prev.copy(b.pos);b.velocity.copy(dir).multiplyScalar(420);b.life=.75;b.near=Infinity;b.hit=false;b.mesh.position.copy(b.pos);b.mesh.quaternion.setFromUnitVectors(V(0,0,-1),dir);b.mesh.scale.set(1,1,3);pulseLight(p,100,.065);AudioFX.burst(.065,.065,1900);return true;}
function updateSupport(dt){for(const d of [...supports]){d.life-=dt;d.shotCd-=dt;if(d.life<=0||d.ammo<=0){removeSupport(d,d.life<=0?'вылет завершён':'боекомплект исчерпан');continue;}const p=d.model.position;let target=null,ground=false,best=Infinity;
 if(S.role==='fpv'){for(const a of [...(isPlane()?[]:S.activeObjectives),...defenders.filter(d=>d.active&&d.hasSight&&d.lock>.7)]){if(a.destroyed)continue;const score=p.distanceTo(a.origin)-(a.type==='defense'?60:0);if(score<best){target=a;best=score;ground=true;}}}
 if(!target){for(const e of enemies){const score=p.distanceTo(e.model.position)-(e.type==='rocket'?65:e.type==='cruise'?25:0);if(score<best){target=e;best=score;}}}
 d.target=target;let destination;if(target){destination=(ground?target.origin:target.model.position).clone().add(ground?V(0,18,0):V(0,4,14));}else{const anchor=S.role==='fpv'?S.position:assets.find(a=>!a.destroyed)?.origin||S.position;const a=S.clock*.35+d.phase;destination=V(anchor.x+Math.cos(a)*25,27+d.phase,anchor.z+Math.sin(a)*20);}
 const delta=destination.sub(p),length=delta.length();if(length>.1){delta.normalize();p.addScaledVector(delta,Math.min(length,(26+S.upgrades.uav*2)*dt));d.model.quaternion.setFromUnitVectors(V(0,0,-1),delta);d.model.rotateZ(Math.sin(S.clock*2+d.phase)*.08);}spinProps(d.model,dt*80);
 if(!target||d.shotCd>0)continue;if(ground){if(Math.hypot(p.x-target.origin.x,p.z-target.origin.z)<6){const m=mesh(bombGeo,bombMaterial,scene);m.position.copy(p).add(V(0,-.6,0));bombs.push({mesh:m,pos:m.position.clone(),velocity:V(),life:8,damage:52*(1+S.upgrades.uav*.2),source:'support'});d.ammo--;d.shotCd=6;pulseLight(p,35,.08);toast(`БПЛА ${pad(d.id)} · сброс по цели «${target.name}»`,1.5);}}
 else if(p.distanceTo(target.model.position)<83&&supportBullet(d,target)){d.ammo--;d.shotCd=.8;}
 }}
function targetsForDroneRound(round) {
  if (isPlane()) return [planeObjectives[round - 1]];
  const first = (round - 1) * 2;
  return objectives.slice(first, first + 2);
}
function startWave() {
  resetActiveOperation();
  if(S.campaign==='operations')checkpoint('mission');
  resetTouchControls();
  resetDroneCrash();
  if (S.role==='fpv') prepareDroneWreck(isPlane());
  clearCombat();
  S.phase = 'playing';
  S.waveClock = 0;
  S.spawned = 0;
  S.spawnTimer = 1.25;
  S.plan = makeWavePlan(S.round, S.role);
  S.eventAt = isPlane() || isStrike() ? Infinity : S.round >= 3 && S.role !== 'fpv' ? rnd(18,24) : rnd(11,17);
  S.salvoDone = S.role === 'fpv' || isStrike() || S.round < 3;
  S.salvoRemaining = 0;
  S.salvoCd = 0;
  S.salvoAt = 8;
  S.eventType = ['swarm','missiles','combo'][Math.floor(Math.random() * 3)];
  if (S.round < 3 && S.eventType === 'missiles') S.eventType = 'swarm';
  S.eventDone = false;
  S.roundKills = 0;
  S.roundEarned = 0;
  S.combo = 0;
  S.lastKill = -100;
  S.roundEnding = 0;
  S.missiles = (S.upgrades.evolve ? 2 + S.upgrades.evolve * 2 : 2) + S.missileStock;
  S.missileStock = 0;
  S.supportSerial = 0;
  S.droneReserve = S.role === 'fpv' ? droneDifficulty().reserves : 3;
  S.ammo = S.maxAmmo;
  S.reload = 0;
  S.shotCd = 0;
  S.missileCd = 0;
  S.bombCd = 0;
  S.fpvDamageCd = 0;
  S.ammoDirty = true;
  S.yaw = 0;
  S.pitch = S.role === 'fpv' ? -.22 : .13;
  S.velocity.set(0, 0, 0);
  flight.target = null;
  flight.impacted = false;
  flight.pendingSupport = 0;
  launch.active = false;
  chaseReady = false;
  S.activeObjectives = S.role === 'fpv' ? targetsForDroneRound(S.round) : [];
  let description = 'Воздушные цели на подходе. Защитите инфраструктуру.';
  if (isPlane()) {
    S.playerHp = S.maxPlayerHp;
    beginPlaneFlight(S.activeObjectives[0]);
  } else if (S.role === 'fpv') {
    const middle = S.activeObjectives.reduce((sum, a) => sum.add(a.origin), V()).multiplyScalar(.5);
    S.position.set(middle.x, 29, middle.z + 73);
    S.playerHp = S.maxPlayerHp;
    description = 'Два приоритетных объекта. База противника впереди.';
    if(!opQuad())toast(touch ? 'Джойстик — полёт. Стрелки — высота. Огонь — сброс.' : 'WASD — полёт, Q/E — высота, V — камера. Сбрасывайте над оранжевым кольцом.', 8);
  } else if (isStrike()) {
    beginStrikeRound();
    description = `${strikeMission.title} · ${strikeOrders[strikeMission.kind]}`;
  } else {
    const mobile = S.role === 'mog';
    S.position.set(mobile ? 18 : 0, mobile ? 3.1 : 4.05, mobile ? 55 : 26);
    toast(mobile ? 'Смените позицию: WASD / джойстик. Удерживайте огонь для очереди.' : 'Удерживайте огонь. Цели видны на радаре. R — перезарядка.', 7);
  }
  startOperationRound();
  const important=isPlane()?[planeAircraft,launchBase]:S.role==='fpv'?[quadAircraft,quadField?.root]:
    isStrike()?[strikeLaunchers[strike.profile].root,crewScene?.root]:[operatorDeck,assets[1].model,assets[0].model,districtScene?.root];
  prioritiseMaterials(important);
  if(operation.live)description=opPlan().brief;
  if(opQuad()) {
    S.activeObjectives=[];
    S.eventDone=true;
    S.eventAt=Infinity;
  }
  resetDefenses();
  const flights = isStrike() || opQuad() ? 0 : Math.min(S.supportStock, 1 + S.upgrades.uav);
  S.supportStock -= flights;
  if (isPlane()) flight.pendingSupport = flights;
  else for (let index = 0; index < flights; index++) spawnSupport(index);
  for (const id of ['workshop','pause','captureHint']) $(id).classList.add('hidden');
  if (!isPlane()) {
    updateLaunchPanel();
    banner(`${isStrike() ? 'ЗАДАНИЕ' : S.role === 'fpv' ? 'ВЫЛЕТ' : 'ВОЛНА'} ${pad(S.round)} / 10`, description, 5);
  }
  renderAssetRows();
  updateHUD();
}
function toast(text,duration=3.8){$('toast').textContent=text;S.toastUntil=S.clock+duration;}
function banner(title,sub,duration=4){$('eventTitle').textContent=title;$('eventDescription').textContent=sub;$('eventBanner').classList.add('show');S.eventUntil=S.clock+duration;}
function feedback(kind,title,sub){if(kind==='miss'&&S.clock-S.hitUntil<.28)return;const e=$('hitMessage');e.className='hit-message '+kind;e.style.animation='none';void e.offsetWidth;e.style.animation='';e.classList.add('show');$('hitTitle').textContent=title;$('hitSub').textContent=sub;S.hitUntil=S.clock;$('crosshair').classList.add('hit');}
function killEnemy(e){const p=e.model.position.clone();S.combo=S.clock-S.lastKill<4?S.combo+1:1;S.lastKill=S.clock;let reward=e.reward;if(S.eventType==='combo'&&S.eventDone)reward=Math.round(reward*1.5);if(S.combo>1)reward+=Math.min(S.combo-1,4)*35;S.kills++;S.roundKills++;S.money+=reward;S.roundEarned+=reward;if(e.type==='loiter'||e.type==='fpv')explodeDrone(p,e.velocity,.95);else explosion(p,e.type==='cruise'?1.25:.85);feedback('kill',S.combo>1?`ЦЕЛЬ УНИЧТОЖЕНА ×${S.combo}`:'ЦЕЛЬ УНИЧТОЖЕНА',`${e.lastAttacker==='support'?'БПЛА ПОДДЕРЖКИ · ':''}${spec[e.type].name} · +${money(reward)}`);$('killFlash').style.opacity='.11';removeEnemy(e);}
function hurtEnemy(e,damage,source='player'){if(!enemies.includes(e))return;e.lastAttacker=source;e.hp-=damage;emit(e.model.position,9,0,.35);AudioFX.hit();if(e.hp<=0)killEnemy(e);else feedback('hit',source==='support'?'БПЛА: ПОПАДАНИЕ':'ПОПАДАНИЕ',`${spec[e.type].name} · HP ${Math.ceil(e.hp)} / ${e.maxHp}`);}
const burntMat=new THREE.MeshStandardMaterial({color:0x373a32,metalness:.25,roughness:.95});
function hostileStructure(a){return a.type==='objective'||a.type==='defense'||a.type==='patrol';}
function burnStructure(a) {
 a.model.traverse(m=>{if(m.isMesh&&!m.userData.burnOriginal){m.userData.burnOriginal=m.material;m.material=burntMat;}});
}
function destroyStructure(a,silent=false,blast=true){if(a.destroyed)return;a.destroyed=true;a.hp=0;if(a.type==='defense'){a.active=false;a.lock=0;a.hasSight=false;if(isStrike()){strike.alert=Math.max(0,strike.alert-12);for(const d of strike.base.defenses){if(!d.destroyed&&d!==a&&d.origin.distanceTo(a.origin)<90)d.suppressed=true;}}}
 if(isStrike()&&a.type==='patrol'){strike.alert=Math.min(100,strike.alert+10);if(Math.random()<0.45&&strike.patrolBudget<5){strike.patrolBudget++;toast('МОГ ВЫЗВАЛА ПОДКРЕПЛЕНИЕ',2.4);}}
 if(isStrike()&&(a.type==='patrol'||strikeStructures.includes(a)))beginStrikeCollapse(a,silent);
 else{burnStructure(a);a.model.scale.y=.32;a.model.rotation.z=(hostileStructure(a)?.07:.035)*(Math.random()>.5?1:-1);a.fireTimer=.05;}
 if(!silent){
   if(blast){
     if(!isStrike()&&(a.type==='refinery'||a.fuelNode)){
       startFuelFire(V(a.origin.x,terrainHeight(a.origin.x,a.origin.z)+.2,a.origin.z),a);
     }else explosion(a.origin,a.type==='defense'?1.4:2.6);
   }
   banner(hostileStructure(a)?'ОБЪЕКТ ПОРАЖЁН':'ОБЪЕКТ УНИЧТОЖЕН',a.name+(hostileStructure(a)?' · цель нейтрализована':' · восстановление в мастерской'),3.7);if(hostileStructure(a)){const reward=a.type==='patrol'?110+S.round*10:a.type==='defense'?140+S.round*10:360+S.round*20;S.money+=reward;S.roundEarned+=reward;S.kills++;S.roundKills++;feedback('kill',a.type==='patrol'?'МОГ ОСТАНОВЛЕНА':a.type==='defense'?'ПВО ПОДАВЛЕНА':'ОБЪЕКТ УНИЧТОЖЕН',`${a.name} · +${money(reward)}`);$('killFlash').style.opacity='.18';}else{S.shake=Math.max(S.shake,.2);AudioFX.boom(.7);}}renderAssetRows();}
function hurtStructure(a,damage,blast=true){if(a.destroyed)return;a.hp=Math.max(0,a.hp-damage);if(a.hp<=0)destroyStructure(a,false,blast);else{if(blast)explosion(a.origin,.8);if(hostileStructure(a))feedback('hit','ПОПАДАНИЕ',`${a.name} · HP ${Math.ceil(a.hp)} / ${a.maxHp}`);else{toast(`${a.name} ПОД УДАРОМ · HP ${Math.ceil(a.hp)}%`,3.5);S.shake=Math.max(S.shake,.08);}}if(opRunning('aa'))syncDistrictPower();renderAssetRows();if(S.role!=='fpv'&&!isStrike()&&assets.every(a=>a.destroyed))endGame(false,'Все защищаемые объекты уничтожены.');}
function hurtPlayer(damage){if(S.phase!=='playing'||S.role==='fpv'&&S.fpvDamageCd>0)return;const reduction=(1-Math.min(S.upgrades.armor,3)*.12)/(1+Math.max(0,S.upgrades.armor-3)*.1);S.playerHp=Math.max(0,S.playerHp-damage*reduction);
 if(isStrike())strike.engine=Math.max(35,strike.engine-damage*reduction*(.61-.065*S.upgrades.drive));
 S.shake=Math.max(S.shake,.35);$('damageFlash').style.opacity='.65';AudioFX.boom(.45);toast(`${S.role==='fpv'?'ДРОН ПОД ОБСТРЕЛОМ':'РАСЧЁТ ПОД УДАРОМ'} · ${Math.ceil(S.playerHp)}% БРОНИ`,2.5);if(S.playerHp<=0){if(S.role==='fpv')loseDrone(false);else endGame(false,'Расчёт выведен из строя.');}}
function loseDrone(ram = false) {
  if (S.phase !== 'playing' || S.role !== 'fpv') return false;
  S.phase = 'crashing';
  S.droneReserve = Math.max(0,S.droneReserve-1);
  S.playerHp = 0;
  flight.impacted = isPlane();
  droneCrash.ram = ram;
  beginDroneCrashView(S.position,S.velocity);
  S.velocity.set(0,0,0);
  input.keys.clear();
  resetTouchControls();
  setIntelOpen(false);
  $('captureHint').classList.add('hidden');
  $('damageFlash').style.opacity = '0';
  $('killFlash').style.opacity = '0';
  $('eventBanner').classList.remove('show');
  toast(!opQuad()&&S.activeObjectives.length&&S.activeObjectives.every(a=>a.destroyed) ? 'ПРЯМОЕ ПОПАДАНИЕ' : 'СВЯЗЬ С АППАРАТОМ ПОТЕРЯНА',3);
  updateHUD();
  updateLaunchPanel();
  return true;
}
function finishDroneCrash() {
  S.phase = 'playing';
  if (opQuad() ? quadReadout().complete : S.activeObjectives.length && S.activeObjectives.every(a=>a.destroyed)) {
    completeWave();
    return;
  }
  if (S.droneReserve <= 0) {
    endGame(false, 'Резерв аппаратов исчерпан.');
    return;
  }
  const ram = droneCrash.ram;
  resetDroneCrash();
  flight.impacted = false;
  S.playerHp = S.maxPlayerHp;
  clearRouteHelicopters();
  for (const missile of [...hostileMissiles]) removeHostileMissile(missile);
  for (const bullet of bullets) {
    if (bullet.owner !== 'defense') continue;
    bullet.active = false;
    bullet.mesh.visible = false;
  }
  for (const defense of defenders) {
    defense.lock = 0;
    defense.hasSight = false;
    defense.scan = 0;
    defense.cooldown = Math.max(2.5, defense.cooldown);
  }
  chaseReady = false;
  S.fpvDamageCd = 2;
  updateLaunchPanel();
  updateHUD();
  if (isPlane()) {
    const z = flight.checkpointZ;
    for (const city of routeCities) if (z>=city.minZ) flight.cityVisits.delete(city.id);
    resetRouteAction(z);
    resetTouchControls();
    if (z === flight.launchZ) {
      stagePlaneLaunch();
      exitPointer();
    } else {
      placePlaneAt(z);
      toast(`АППАРАТ ПОТЕРЯН · резерв ${S.droneReserve}. Возврат к пройденному участку.`,4.5);
    }
    return;
  }
  if(opQuad()){resumeQuadOperation();refreshOperationPanel();return;}
  const target = S.activeObjectives.find(a => !a.destroyed) || S.activeObjectives[0];
  S.velocity.set(0,0,0);
  S.position.set(target.origin.x,29,target.origin.z+65);
  S.yaw = 0;
  S.pitch = -.24;
  toast(`${ram ? 'ТАРАН. ' : 'ДРОН ПОТЕРЯН. '}В резерве: ${S.droneReserve}. Новый вылет.`,4);
}
function cameraForward(){return V(0,0,-1).applyEuler(new THREE.Euler(S.pitch,S.yaw,0,'YXZ')).normalize();}
function getAimTarget(cone=.065){const dir=cameraForward();let found=null,best=cone;for(const e of enemies){const v=e.model.position.clone().sub(S.position);const d=v.length();if(d>270)continue;const a=v.normalize().angleTo(dir);if(a<best){found=e;best=a;}}return found;}
function fire(){if(opQuad())return operationCommand();if(isStrike())return fireStrike();if(isPlane()||S.phase!=='playing'||S.shotCd>0||S.reload>0)return;if(S.ammo<=0){reload();return;}
 if(S.role==='fpv'){dropBomb();return;}S.shotCd=S.fireInterval;S.ammo--;S.ammoDirty=true;S.recoil=.12;muzzleLight.intensity=100;AudioFX.shot();
 const b=bullets.find(b=>!b.active)||bullets[0];b.active=true;b.owner='player';b.damage=S.damage;b.mesh.material=bulletMat;b.mesh.visible=true;b.pos.copy(S.position);const dir=cameraForward();const assist=getAimTarget(touch?.04:.022);if(assist){const lead=assist.model.position.clone().sub(S.position).normalize();dir.lerp(lead,touch?.65:.35).normalize();}const spread=S.role==='mog'&&S.velocity.length()>1?.007:.002;dir.add(V(rnd(-spread,spread),rnd(-spread,spread),rnd(-spread,spread))).normalize();b.pos.addScaledVector(dir,2);b.prev.copy(b.pos);b.velocity.copy(dir).multiplyScalar(380);b.life=.8;b.near=Infinity;b.hit=false;b.mesh.position.copy(b.pos);b.mesh.quaternion.setFromUnitVectors(V(0,0,-1),dir);b.mesh.scale.set(1,1,3.5);
 const flashPosition=V((S.ammo%2?.23:-.23),-.37,-2.8).applyEuler(new THREE.Euler(S.pitch,S.yaw,0,'YXZ')).add(S.position);
 emit(flashPosition,3,0,.18);
 writeParticle(3,flashPosition.x,flashPosition.y,flashPosition.z,dir.x*2,dir.y*2,dir.z*2,
   rnd(.35,.51),.085,1.65,1.24,.95);
 if(S.ammo%3===0)emit(flashPosition,1,1,.16);
 if(S.ammo===0)toast('МАГАЗИН ПУСТ · R / кнопка R для перезарядки',2.5);
}
function reload(){if(opQuad())return;if(isStrike())return reloadStrike();if(isPlane()||S.phase!=='playing'||S.reload>0||S.ammo>=S.maxAmmo)return;S.reload=S.reloadTime;S.ammoDirty=true;AudioFX.reload();$('reloadWrap').classList.remove('hidden');$('reloadText').textContent=S.role==='fpv'?'ПОДАЧА БОЕПРИПАСОВ':'ПЕРЕЗАРЯДКА';}
function launchMissile(){if(S.phase!=='playing'||S.role==='fpv'||isStrike())return;if(!S.upgrades.evolve){toast('Ракеты доступны после модернизации комплекса в мастерской.');return;}if(S.missileCd>0){toast(`ПУСКОВАЯ ГОТОВИТСЯ · ${S.missileCd.toFixed(1)} С`);return;}if(S.missiles<=0){toast('Ракеты закончились. Пополнение перед следующей волной.');return;}const target=getAimTarget(.35+S.upgrades.radar*.035);if(!target){toast('Наведите прицел ближе к воздушной цели для захвата.');return;}S.missiles--;S.missileCd=Math.max(3,5-(S.upgrades.evolve-1)*.65);const m=new THREE.Group();fuselage(m,1.8,.13,MAT.white);wing(m,[[0,.1],[.4,.75],[0,.65],[-.4,.75]],.03,MAT.white);
 m.position.copy(S.position).add(V(1,-.3,0).applyAxisAngle(camera.up,S.yaw));
 m.quaternion.setFromUnitVectors(missileForward,target.model.position.clone().sub(m.position).normalize());
 scene.add(m);igniteRocketMotor(m,'guided',m.position);guided.push({mesh:m,target,life:4});
 AudioFX.burst(.35,.6,1600);toast('ПУСК · ЦЕЛЬ ЗАХВАЧЕНА',1.8);}
function bombLandingPoint(){const h=Math.max(1,S.position.y-2);const vy=S.velocity.y;const t=(vy+Math.sqrt(vy*vy+2*13*h))/13;return V(S.position.x+S.velocity.x*t+env.wind*.03*t*t,.15,S.position.z+S.velocity.z*t);}
function dropBomb(){if(opQuad()||isPlane()||S.shotCd>0||S.reload>0||S.ammo<=0)return;S.ammo--;S.shotCd=.65;S.ammoDirty=true;S.recoil=.06;const m=mesh(bombGeo,bombMaterial,scene);m.position.copy(S.position).add(V(0,-.6,0));bombs.push({mesh:m,pos:m.position.clone(),velocity:S.velocity.clone().add(V(0,-1,0)),life:8});AudioFX.burst(.12,.3,750);muzzleLight.intensity=15;toast('СБРОС БОЕПРИПАСА',1);}
function detonateBomb(b){b.pos.y=Math.max(.3,b.pos.y);explosion(b.pos,b.source==='support'?1.05:1.45);for(const a of [...(isPlane()?[]:S.activeObjectives),...defenders.filter(d=>defensePresent(d))]){if(a.destroyed)continue;const d=Math.hypot(a.origin.x-b.pos.x,a.origin.z-b.pos.z);if(d<12)hurtStructure(a,Math.round((b.damage||110*(1+S.upgrades.power*.25))*(1-d/23)));else if(d<20)feedback('miss','МИМО',`${a.name} · ${Math.round(d)} М ОТ ЦЕЛИ`);}scene.remove(b.mesh);const i=bombs.indexOf(b);if(i>=0)bombs.splice(i,1);}
function triggerEvent(){S.eventDone=true;if(isPlane()||isStrike()||opQuad())return;if(S.role==='fpv'){if(S.eventType==='combo'){banner('ОКНО ДЛЯ УДАРА','Разведка уточнила координаты. Боеприпасы пополнены.',4);S.ammo=S.maxAmmo;S.ammoDirty=true;}else{S.defenseSurgeUntil=S.clock+7;for(const d of defenders)if(d.active&&!d.destroyed)d.cooldown=Math.max(.5,d.cooldown*.65);banner('ПВО БАЗЫ АКТИВИРОВАНО','Наземные зенитные установки усиливают огонь на 7 секунд. Смените курс и высоту.',5);}return;}
 if(S.eventType==='swarm'){banner('РОЙ БЕСПИЛОТНИКОВ','Несколько малых целей. Следите за низкими высотами.',5);for(let i=0;i<3;i++)spawnEnemy('fpv',true);}
 else if(S.eventType==='missiles'){banner('КРЫЛАТЫЕ РАКЕТЫ','Скоростные цели на малой высоте. Приоритетный перехват.',5);spawnEnemy('cruise',true);spawnEnemy('cruise',true);}
 else banner('КОМБО-ПЕРЕХВАТ','До конца волны: +50% за сбитые цели. Серия усиливает награду.',5);
}
const coverRay=new THREE.Ray(),coverPoint=V();
const settlementRay = new THREE.Ray();
const settlementPoint = V();
const expandedBuilding = new THREE.Box3();
function settlementHitDistance(start, end, padding = 0) {
  const length = start.distanceTo(end);
  if (length < .001) return Infinity;
  const minZ = Math.min(start.z,end.z)-padding;
  const maxZ = Math.max(start.z,end.z)+padding;
  const minX = Math.min(start.x,end.x)-padding;
  const maxX = Math.max(start.x,end.x)+padding;
  const minY = Math.min(start.y,end.y)-padding;
  let nearest = Infinity;
  settlementRay.set(start,end.clone().sub(start).multiplyScalar(1/length));
  for (const area of settlementCover) {
    if (area.maxZ<minZ || area.minZ>maxZ) continue;
    for (const building of area.buildings) {
      if (building.min.z>maxZ || building.max.z<minZ || building.min.x>maxX || building.max.x<minX || building.max.y<minY) continue;
      const bounds = padding ? expandedBuilding.copy(building).expandByScalar(padding) : building;
      if (bounds.containsPoint(start)) return 0;
      if (settlementRay.intersectBox(bounds,settlementPoint)) {
        const distance = start.distanceTo(settlementPoint);
        if (distance<=length) nearest=Math.min(nearest,distance);
      }
    }
  }
  return nearest;
}
function coverDistance(start,end) {
  const length=start.distanceTo(end);
  if(length<.01)return Infinity;
  let nearest=isPlane()?settlementHitDistance(start,end):Infinity;
  coverRay.set(start,end.clone().sub(start).normalize());
  for(const a of isStrike()?strikeCover:objectives) {
    if(a.destroyed||!a.coverBox)continue;
    if(coverRay.intersectBox(a.coverBox,coverPoint)) {
      const distance=start.distanceTo(coverPoint);
      if(distance>.3&&distance<length-.2)nearest=Math.min(nearest,distance);
    }
  }
  return nearest;
}
function defenseHasLineOfSight(d,target=S.position){return coverDistance(d.origin,target)===Infinity;}
function resetDefenses() {
  S.defenseSurgeUntil = 0;
  $('pvoAlert').classList.add('hidden');
  for (const d of defenders) {
    d.root.visible = defensePresent(d);
    d.active = d.root.visible && !d.destroyed && S.round >= d.unlockRound;
    d.lock = 0;
    d.cooldown = 1.5 + (d.id % 11) * .12;
    d.rounds = 24;
    d.reload = 0;
    d.burst = 0;
    d.pause = 0;
    d.ammo = droneDifficulty().missiles;
    d.scan = 0;
    d.hasSight = false;
  }
}
function removeHostileMissile(m){const i=hostileMissiles.indexOf(m);if(i<0)return;hostileMissiles.splice(i,1);scene.remove(m.mesh);m.mesh.traverse(disposeModelPart);}
function fireHostileTracer(muzzle, {speed,damage,lead,spread,life,length,source,aimPoint}) {
  const bullet = bullets.find(b => !b.active);
  if (!bullet) return false;
  const distance = muzzle.distanceTo(aimPoint||S.position);
  const aim = aimPoint?aimPoint.clone():S.position.clone().addScaledVector(S.velocity,distance/speed*lead);
  const direction = aim.sub(muzzle).normalize().add(V(rnd(-spread,spread),rnd(-spread*.8,spread*.8),rnd(-spread,spread))).normalize();
  bullet.active = true;
  bullet.owner = 'defense';
  bullet.source = source;
  bullet.damage = damage;
  const fromHelicopter = source==='helicopter';
  bullet.mesh.material = fromHelicopter||source==='patrol' ? helicopterTracerMat : bulletMat;
  bullet.mesh.visible = true;
  bullet.pos.copy(muzzle);
  bullet.prev.copy(muzzle);
  bullet.velocity.copy(direction).multiplyScalar(speed);
  bullet.life = life;
  bullet.nearReported = false;
  bullet.mesh.position.copy(muzzle);
  bullet.mesh.quaternion.setFromUnitVectors(V(0,0,-1),direction);
  const width = fromHelicopter?1.75:1.2;
  bullet.mesh.scale.set(width,width,length);
  pulseLight(muzzle,fromHelicopter?330:210,.08);
  emit(muzzle,3,0,.12);
  AudioFX.burst(.08,.20/(1+distance/100),1900,'noise',isPlane()?flightPan(muzzle):0);
  return true;
}
function fireDefenseGun(d) {
  d.root.updateWorldMatrix(true,true);
  const muzzle = d.root.userData.pitch.localToWorld(d.root.userData.ports[d.burst%2].clone());
  const difficulty = droneDifficulty();
  const fired = fireHostileTracer(muzzle, {
    speed:isPlane()?(d.route?245:170):125,
    damage:(6.5+S.round*.25)*difficulty.damage*(d.city ? .82 : 1),
    lead:isPlane()?.92:.5,spread:.015*difficulty.spread,life:d.route?2.1:1.65,
    length:d.route?5.5:3.2,source:'ground'
  });
  if (!fired) return;
  d.rounds--;
  d.burst++;
  d.cooldown = (S.clock<S.defenseSurgeUntil?.16:.27)*difficulty.lock;
  if (d.burst>=5) {
    d.burst=0;
    d.pause=1.35*difficulty.lock;
  }
  if (d.rounds<=0) d.reload=3.4;
}
function launchHostileMissile(d) {
  if (S.role !== 'fpv' || !d.active || d.destroyed || d.kind !== 'sam' || d.ammo <= 0 || hostileMissiles.length >= 4) return null;
  d.root.updateWorldMatrix(true, true);
  const muzzle = d.root.userData.pitch.localToWorld(d.root.userData.ports[0].clone());
  const model = new THREE.Group();
  fuselage(model,2.25,.13,MAT.white);
  for (let i = 0; i < 4; i++) {
    const fin = new THREE.Group();
    fin.rotation.z = i * Math.PI / 2;
    model.add(fin);
    wing(fin,[[0,.4],[.35,1.02],[0,.88]],.03,MAT.white);
  }
  batchStatic(model);
  model.position.copy(muzzle);
  const direction = S.position.clone().sub(muzzle).normalize();
  model.quaternion.setFromUnitVectors(V(0,0,-1),direction);
  scene.add(model);
  const missile = {mesh:model,pos:model.position,dir:direction,life:d.route ? 9 : 7.5,
    speed:isPlane() ? (d.route ? 135 : 67) : 34 + S.round * .8,
    damage:(22 + S.round * .8) * droneDifficulty().damage,source:d.id};
  hostileMissiles.push(missile);
  d.ammo--;
  d.cooldown = 11.5 * droneDifficulty().lock;
  d.lock = 0;
  igniteRocketMotor(model,'hostile',muzzle);
  AudioFX.burst(.4,.35/(1+muzzle.distanceTo(S.position)/100),1100);
  toast('ПУСК ЗРК · СМЕНИТЕ КУРС И ВЫСОТУ',4);
  return missile;
}
function updateDefenseAlert() {
  const box=$('pvoAlert');
  if(S.role!=='fpv'||S.phase!=='playing'){
    box.classList.add('hidden');
    return;
  }
  let missileDistance=Infinity;
  let helicopterDistance=Infinity;
  for(const missile of hostileMissiles)missileDistance=Math.min(missileDistance,missile.pos.distanceTo(S.position));
  for(const helicopter of routeHelicopters){
    if(helicopter.tracking)helicopterDistance=Math.min(helicopterDistance,helicopter.model.position.distanceTo(S.position));
  }
  const incoming=missileDistance<Infinity;
  const locked=defenders.find(d=>d.active&&!d.destroyed&&d.kind==='sam'&&d.ammo>0&&d.hasSight&&d.lock>.3);
  const firing=defenders.some(d=>d.active&&!d.destroyed&&d.kind==='gun'&&d.hasSight&&d.lock>.8);
  const helicopterNearby=helicopterDistance<440;
  box.classList.toggle('hidden',!incoming&&!locked&&!firing&&!helicopterNearby);
  box.classList.toggle('danger',incoming);
  if(incoming){
    $('pvoAlertTitle').textContent='РАКЕТА НА ПОДХОДЕ';
    $('pvoAlertText').textContent=`${Math.round(missileDistance)} М · СМЕНИТЕ КУРС И ВЫСОТУ`;
  }else if(locked){
    $('pvoAlertTitle').textContent='ЗАХВАТ РЛС';
    $('pvoAlertText').textContent=`${locked.name} · СМЕНИТЕ КУРС И ВЫСОТУ`;
  }else if(helicopterNearby){
    $('pvoAlertTitle').textContent='ВЕРТОЛЁТ В СЕКТОРЕ';
    $('pvoAlertText').textContent=`${Math.round(helicopterDistance)} М · ВОЗДУШНЫЙ ПАТРУЛЬ`;
  }else if(firing){
    $('pvoAlertTitle').textContent='ЗЕНИТНЫЙ ОГОНЬ';
    $('pvoAlertText').textContent='НАЗЕМНЫЕ УСТАНОВКИ ВЕДУТ ОБСТРЕЛ';
  }
}
const relativeProjectilePath = new THREE.Line3();
const projectileOrigin = V();
const projectileNearest = V();
function projectilePlayerDistanceSq(start, end) {
  const previous = isPlane() ? flight.previous : isStrike() ? strike.previous : S.position;
  relativeProjectilePath.set(start.clone().sub(previous), end.clone().sub(S.position));
  relativeProjectilePath.closestPointToPoint(projectileOrigin,true,projectileNearest);
  return projectileNearest.lengthSq();
}
function projectileHitsPlayer(start, end, radius) {return projectilePlayerDistanceSq(start,end)<radius*radius;}
function spawnRouteHelicopter(city, index) {
  const model = makeRouteHelicopter();
  const nearestPad = S.position.x>0 ? 1 : 0;
  const pad = city.pads[index===0 ? nearestPad : 1-nearestPad];
  model.position.copy(pad);
  approachWorld.add(model);
  const helicopter = {city,model,pad,side:Math.sign(pad.x),age:0,velocity:V(),retreat:0,
    cooldown:1.9+index*.55,shots:0,soundTime:0,tracking:true};
  routeHelicopters.push(helicopter);
}
function removeRouteHelicopter(helicopter) {
  approachWorld.remove(helicopter.model);
  helicopter.model.traverse(part=>{
    if(part.isMesh)disposeModelPart(part);
    if(part.isSprite)part.material.dispose();
  });
  const index=routeHelicopters.indexOf(helicopter);
  if(index>=0)routeHelicopters.splice(index,1);
}
function clearRouteHelicopters() {
  for (const helicopter of [...routeHelicopters]) removeRouteHelicopter(helicopter);
}
function updateRouteHelicopters(dt) {
  if (!isPlane() || flight.impacted || S.phase!=='playing') return;
  const city = routeCityAt(S.position.z,410);
  if (city && S.position.z>=city.minZ && !flight.cityVisits.has(city.id)) {
    flight.cityVisits.add(city.id);
    const patrolSize = S.droneDifficulty==='hard' ? 2 : S.droneDifficulty==='easy'&&city.id===1 ? 0 : 1;
    for (let index=0;index<patrolSize;index++) spawnRouteHelicopter(city,index);
    banner(city.name.toUpperCase(),patrolSize?'Вертолётный патруль впереди.':'Городской участок маршрута.',5);
    if (patrolSize) AudioFX.burst(.32,.3,540,'tone');
  }
  for (const visited of routeCities) {
    if (flight.cityVisits.has(visited.id) && S.position.z<visited.minZ-125) {
      flight.checkpointZ=Math.min(flight.checkpointZ,visited.minZ-150);
    }
  }
  const difficulty=droneDifficulty();
  for (const helicopter of [...routeHelicopters]) {
    const {model,side,pad} = helicopter;
    const position = model.position;
    helicopter.age+=dt;
    helicopter.cooldown-=dt;
    helicopter.soundTime-=dt;
    helicopter.tracking=helicopter.retreat===0 && helicopter.age<44 &&
      S.position.z>=helicopter.city.minZ-155 && S.position.z<=helicopter.city.maxZ+450;
    let destination;
    let speed = S.droneDifficulty==='hard' ? 130 : 117;
    if (!helicopter.tracking) {
      helicopter.retreat+=dt;
      destination=V(position.y>151?side*410:position.x,172,position.z+145);
    } else if (helicopter.age<1.45) {
      destination=V(pad.x,49,pad.z+21);
      speed=42;
    } else {
      const swing=Math.sin(helicopter.age*.43+side*.35);
      const lead=112+swing*39;
      const spacing=clamp(lead*Math.min(.43,camera.aspect*.53),20,57);
      const lateral=clamp(S.position.x+side*spacing,-83,83);
      destination=V(lateral,clamp(S.position.y+12+Math.cos(helicopter.age*.69)*14,24,172),
        S.position.z-lead);
    }
    const previous=position.clone();
    const displacement=destination.sub(position);
    const distance=displacement.length();
    const desiredVelocity=displacement.multiplyScalar(Math.min(speed,distance*3)/Math.max(distance,.001));
    helicopter.velocity.lerp(desiredVelocity,1-Math.exp(-dt*3.8));
    position.addScaledVector(helicopter.velocity,dt);
    const direction=helicopter.velocity.clone().normalize();
    if (direction.lengthSq()>.01) {
      const yaw=Math.atan2(-direction.x,-direction.z);
      const difference=Math.atan2(Math.sin(yaw-model.rotation.y),Math.cos(yaw-model.rotation.y));
      model.rotation.set(clamp(direction.y*.23,-.24,.24),model.rotation.y+difference*Math.min(1,dt*4),clamp(-difference*.33,-.5,.5),'YXZ');
    }
    model.userData.slots.main.rotation.y += dt*42;
    model.userData.slots.tail.rotation.x += dt*101;
    model.userData.lights[0].material.opacity = .3+.7*Math.max(0,Math.cos(helicopter.age*7))**6;
    const range=position.distanceTo(S.position);
    if (helicopter.retreat>5 || range>1040) {
      removeRouteHelicopter(helicopter);
      continue;
    }
    if (range<430 && helicopter.soundTime<=0) {
      const volume=.36/(1+range/110),pan=flightPan(position);
      AudioFX.burst(.29,volume,88,'tone',pan);
      AudioFX.burst(.22,volume*.54,420,'noise',pan);
      helicopter.soundTime=.32;
    }
    if (helicopter.tracking && projectileHitsPlayer(previous,position,3.65)) {
      explosion(position.clone(),1.18);
      removeRouteHelicopter(helicopter);
      loseDrone(true);
      return;
    }
    if (!helicopter.tracking || helicopter.age<1.7 || range>222 || helicopter.cooldown>0 || S.fpvDamageCd>0) continue;
    const muzzle=position.clone().add(V(0,-.36,-1.25).applyEuler(model.rotation));
    if (coverDistance(muzzle,S.position)<Infinity) continue;
    const fired=fireHostileTracer(muzzle,{speed:220,damage:(3.4+S.round*.19)*difficulty.damage,
      lead:.77,spread:.031*difficulty.spread,life:1.55,length:7.8,source:'helicopter'});
    if (fired) {
      helicopter.shots++;
      helicopter.cooldown=(helicopter.shots%3===0?2.75:.38)*difficulty.lock;
    }
  }
}
function updateDefenses(dt) {
  if (S.role !== 'fpv' || isPlane() && flight.impacted) return;
  const difficulty = droneDifficulty();
  for (const d of defenders) {
    d.active = defensePresent(d) && !d.destroyed && S.round >= d.unlockRound;
    if (!d.active) continue;
    d.cooldown = Math.max(0,d.cooldown-dt);
    d.pause = Math.max(0,d.pause-dt);
    if (d.reload > 0) {
      d.reload = Math.max(0,d.reload-dt);
      if (d.reload === 0) d.rounds = 24;
    }
    const delta = S.position.clone().sub(d.origin);
    const weatherRange = d.kind === 'gun' ? (env.weather === 'fog' ? .72 : env.time === 'night' ? .88 : 1) : 1;
    const range = (d.range + (isPlane() && !d.route ? 35 : 0)) * difficulty.range * weatherRange;
    const distance = delta.length();
    if (distance > range + 175) {
      d.hasSight = false;
      d.lock = 0;
      d.scan = 0;
      continue;
    }
    const desiredYaw = Math.atan2(-delta.x,-delta.z);
    const desiredPitch = Math.atan2(delta.y,Math.hypot(delta.x,delta.z));
    const yaw = d.root.userData.yaw;
    const pitch = d.root.userData.pitch;
    const turn = Math.atan2(Math.sin(desiredYaw-yaw.rotation.y),Math.cos(desiredYaw-yaw.rotation.y));
    yaw.rotation.y += turn * Math.min(1,dt*3);
    pitch.rotation.x = lerp(pitch.rotation.x,clamp(desiredPitch,-.08,1.35),Math.min(1,dt*3.5));
    d.scan -= dt;
    if (d.scan <= 0) {
      d.scan = .2;
      d.hasSight = distance < range && S.position.y > 2.7 && S.fpvDamageCd <= 0 && defenseHasLineOfSight(d);
    }
    d.lock = clamp(d.lock+(d.hasSight?dt:-dt*2.5),0,3.5);
    if (!d.hasSight || Math.abs(turn) > .2 || d.cooldown > 0) continue;
    if (d.kind === 'gun') {
      if (d.lock > .75 * difficulty.lock && d.pause === 0 && d.reload === 0) fireDefenseGun(d);
    } else if (d.lock > (d.route ? 1.48 : 2.2) * difficulty.lock && d.ammo > 0) launchHostileMissile(d);
  }
  for (const missile of [...hostileMissiles]) {
    if (!hostileMissiles.includes(missile)) continue;
    missile.life -= dt;
    const previous = missile.pos.clone();
    const desired = S.position.clone().sub(missile.pos).normalize();
    missile.dir.lerp(desired,1-Math.exp(-dt*(isPlane() ? .87 : 1.35))).normalize();
    missile.pos.addScaledVector(missile.dir,missile.speed*dt);
    missile.mesh.quaternion.setFromUnitVectors(V(0,0,-1),missile.dir);
    updateRocketMotor(missile.mesh,dt);
    const blocked = coverDistance(previous,missile.pos);
    if (blocked < Infinity) {
      missile.pos.copy(previous).addScaledVector(missile.dir,blocked);
      explosion(missile.pos.clone(),.65);
      removeHostileMissile(missile);
    } else if (projectileHitsPlayer(previous,missile.pos,isPlane()?2.2:1.5)) {
      explosion(missile.pos.clone(),1);
      removeHostileMissile(missile);
      hurtPlayer(missile.damage);
      if (S.phase !== 'playing') break;
    } else if (missile.life <= 0 || missile.pos.y < .35) {
      explosion(missile.pos.clone().setY(Math.max(.3,missile.pos.y)),.55);
      removeHostileMissile(missile);
    }
  }
  updateDefenseAlert();
}
const upgrades=[
 {id:'power',branch:'ОГНЕВАЯ МОЩЬ',name:'Усиленный боеприпас',description:'Урон +30% за уровень. FPV: усиленные бомбы. Восемь ступеней развития.',base:480,max:8},
 {id:'service',branch:'ОБСЛУЖИВАНИЕ',name:'Механизм подачи',description:'Больше боезапас, быстрее перезарядка. Восемь ступеней развития.',base:420,max:8},
 {id:'armor',branch:'ЗАЩИТА РАСЧЁТА',name:'Броня и экранирование',description:'+35 прочности за уровень. Снижение входящего урона с плавным насыщением.',base:460,max:8},
 {id:'radar',branch:'ОБНАРУЖЕНИЕ',name:'Обзорная РЛС',description:'+100 м обзора и более широкий захват ракет за уровень. До 520 м.',base:600,max:3},
 {id:'evolve',branch:'МОДЕРНИЗАЦИЯ',name:'Комплекс «Панцирь»',description:'Три модификации: выше урон и темп огня, 4 / 6 / 8 ракет на волну.',base:1800,max:3},
 {id:'uav',branch:'АВТОНОМНАЯ ПОДДЕРЖКА',name:'Управление звеном',description:'+1 аппарат одновременно, +20% урона БПЛА и +6 с полёта за уровень.',base:1400,max:3},
 {id:'drive',branch:'ХОДОВАЯ',name:'Трансмиссия',description:'Выше скорость и меньше потеря тяги при попаданиях.',base:475,max:4},
 {id:'repair',branch:'ПОЛЕВОЙ РЕМОНТ',name:'Восстановить броню',description:'Полностью восстановить расчёт. Инфраструктура — в разделе «Ремонт объектов».',base:300,max:Infinity}
];
function upgradePrice(u){if(u.id==='repair')return u.base;const level=S.upgrades[u.id]||0;return Math.round(u.base*(level<3?1+level*.7:3.1*Math.pow(1.45,level-3)));}
function upgradeUnlockRound(u){const next=(S.upgrades[u.id]||0)+1;if(u.id==='evolve')return [1,4,7][next-1]||7;if(u.id==='uav'||u.id==='radar')return [1,3,5][next-1]||5;return u.max===8&&next>3?next:1;}
function canRepairPlayer(){return S.playerHp<S.maxPlayerHp||isStrike()&&strike.engine<100;}
function buyUpgrade(id){if(S.phase!=='shop')return false;const u=upgrades.find(u=>u.id===id);if(!u||opQuad()&&!['armor','service'].includes(id)||S.role==='fpv'&&id==='evolve'||isStrike()&&['evolve','uav'].includes(id)||id==='drive'&&!isStrike())return false;const level=S.upgrades[id]||0,cost=upgradePrice(u);if(S.money<cost||upgradeUnlockRound(u)>S.round||(id!=='repair'&&level>=u.max)||(id==='repair'&&!canRepairPlayer()))return false;
 S.money-=cost;if(id==='repair'){S.playerHp=S.maxPlayerHp;if(isStrike())strike.engine=100;}else{S.upgrades[id]++;const oldMax=S.maxPlayerHp;weaponStats();if(id==='armor')S.playerHp=Math.min(S.maxPlayerHp,S.playerHp+S.maxPlayerHp-oldMax);if(id==='evolve'){setWeaponModel();if(S.role==='aa'){const upgraded=makeTurret(true);upgraded.position.copy(staticTurret.position);while(staticTurret.children.length){const c=staticTurret.children[0];staticTurret.remove(c);c.traverse(disposeModelPart);}while(upgraded.children.length)staticTurret.add(upgraded.children[0]);staticTurret.userData=upgraded.userData;}}}
 AudioFX.confirm();checkpoint();renderUpgrades();updateHUD();return true;
}
function upgradeButton(u){const level=S.upgrades[u.id]||0,cost=upgradePrice(u),unlock=upgradeUnlockRound(u);const maxed=u.id!=='repair'&&level>=u.max,full=u.id==='repair'&&!canRepairPlayer(),locked=unlock>S.round;const b=document.createElement('button');b.className='upgrade';b.dataset.upgrade=u.id;b.disabled=maxed||full||locked||S.money<cost;const planeUpgrade=isPlane()?{power:['Усиление удара','Повышает урон при столкновении с объектом.'],service:['Настройка управления','Ускоряет отклик на поворот, набор высоты и снижение.']}[u.id]:null;const strikeUpgrade=isStrike()?{
 power:['Усиление боеприпасов','Увеличивает урон обоих типов пуска.'],
 service:['Механизм заряжания','Сокращает ожидание перезарядки и увеличивает боезапас.'],
 radar:['Привод наведения','Сокращает время сведения на отметке.'],
 repair:['Ремонт машины','Полностью восстанавливает броню и двигатель.']
}[u.id]:null;
const civilUpgrade=opQuad()?{
  service:['Полётный контроллер','Каждая ступень улучшает отклик и увеличивает скорость на 8%.'],
  armor:['Рамка винтов','Укрепляет аппарат и помогает перенести жёсткую посадку.']
}[u.id]:null;
const wording=civilUpgrade||strikeUpgrade||planeUpgrade;
const name=wording?.[0]||(S.role==='fpv'&&u.id==='repair'?'Ремонт FPV-станции':u.name),description=wording?.[1]||u.description;
 b.innerHTML=`<span class="branch">${u.branch}${Number.isFinite(u.max)?' / '+level+' из '+u.max:''}</span><b>${name}</b><small>${description}</small><span class="cost">${maxed?'МАКСИМАЛЬНЫЙ УРОВЕНЬ':full?'БРОНЯ В НОРМЕ':locked?'ПОСЛЕ ВОЛНЫ '+pad(unlock):money(cost)+' ↗'}</span>`;b.addEventListener('click',()=>buyUpgrade(u.id));return b;
}
function repairCost(index){const a=assets[index];return !a||a.hp>=a.maxHp?0:Math.ceil((a.maxHp-a.hp)*(10+S.round*.6)+(a.destroyed?600+S.round*45:0));}
function repairAsset(index){if(S.phase!=='shop'||S.role==='fpv'||isStrike()||!Number.isInteger(index))return false;const a=assets[index],cost=repairCost(index);if(!a||!cost||S.money<cost)return false;S.money-=cost;a.hp=a.maxHp;a.destroyed=false;a.fireTimer=0;a.model.scale.set(1,1,1);a.model.rotation.set(0,0,0);a.model.traverse(m=>{if(m.isMesh&&m.userData.burnOriginal){m.material=m.userData.burnOriginal;delete m.userData.burnOriginal;}});
 for(let i=0;i<PARTICLE_COUNT;i++){const k=i*3;if((particles.type[i]===1||particles.type[i]===3||particles.type[i]===4)&&Math.hypot(particles.pos[k]-a.origin.x,particles.pos[k+2]-a.origin.z)<23){particles.life[i]=0;particles.opacity[i]=0;}}stageParticles();
 if(opRunning('aa'))syncDistrictPower();
 AudioFX.confirm();toast(a.name+' · восстановлен до 100%',4);checkpoint();renderAssetRows();renderUpgrades();updateHUD();return true;
}
function campaignProgress() {
  if(opQuad())return careerBest('quad').filter(Boolean).length+' / 10';
  if (isStrike()) return strikeProgress();
  if (S.role!=='fpv') return `${assets.filter(a=>!a.destroyed).length} / 4`;
  const targets=missionObjectives();
  return `${targets.filter(a=>a.destroyed).length} / ${targets.length}`;
}
function renderRepairs(){const grid=$('repairGrid');grid.innerHTML='';for(const [index,a] of assets.entries()){const cost=repairCost(index),b=document.createElement('button');b.className='upgrade'+(a.destroyed?' repair-destroyed':'');b.dataset.repair=String(index);b.disabled=cost===0||S.money<cost;b.innerHTML=`<span class="branch">${a.destroyed?'ВОССТАНОВЛЕНИЕ ИЗ РУИН':a.hp<a.maxHp?'РЕМОНТ ПОВРЕЖДЕНИЙ':'ОБЪЕКТ ИСПРАВЕН'}</span><b>${a.name}</b><small>HP ${Math.ceil(a.hp)} / ${a.maxHp}${cost?' → '+a.maxHp:''}. ${a.destroyed?'Вернуть объект в строй с полной прочностью.':'Полностью восстановить прочность объекта.'}</small><span class="cost">${cost?money(cost)+' ↗':'100% / РЕМОНТ НЕ НУЖЕН'}</span>`;b.addEventListener('click',()=>repairAsset(index));grid.appendChild(b);}
 const damaged=assets.filter(a=>a.hp<a.maxHp).length;$('shopTabRepair').textContent='РЕМОНТ ОБЪЕКТОВ'+(damaged?' · '+damaged:'');$('intactCount').textContent=campaignProgress();
}
function supplyPrice(kind){return kind==='uav'?650+S.round*65:260+S.round*15;}
function buySupply(kind){if(S.phase!=='shop'||opQuad()||isStrike()||!['uav','missile'].includes(kind))return false;const cost=supplyPrice(kind);if(S.money<cost)return false;if(kind==='uav'){if(S.supportStock>=1+S.upgrades.uav)return false;S.supportStock++;}else{if(S.role==='fpv'||!S.upgrades.evolve||S.missileStock>=8)return false;S.missileStock++;}S.money-=cost;AudioFX.confirm();checkpoint();renderUpgrades();updateHUD();return true;}
function renderSupportCards(){const grid=$('supportGrid');grid.innerHTML='';grid.appendChild(upgradeButton(upgrades.find(u=>u.id==='uav')));const cap=1+S.upgrades.uav,full=S.supportStock>=cap,b=document.createElement('button');b.className='upgrade';b.dataset.supply='uav';b.disabled=full||S.money<supplyPrice('uav');b.innerHTML=`<span class="branch">ВЫЛЕТ НА СЛЕДУЮЩУЮ ВОЛНУ / ${S.supportStock} из ${cap}</span><b>${isPlane()?'Поддержка у базы':S.role==='fpv'?'Ударный БПЛА':'БПЛА-перехватчик'}</b><small>${isPlane()?'Вылетает на подлёте к базе и подавляет её ПВО.':S.role==='fpv'?'Сам находит отмеченные наземные объекты и сбрасывает боеприпасы.':'Сам выбирает воздушные цели. Приоритет — снаряды РСЗО и крылатые ракеты.'} Полёт ${44+S.upgrades.uav*6} с; БК ${S.role==='fpv'?(3+Math.floor(S.upgrades.uav/2))+' бомбы':(15+S.upgrades.uav*3)+' выстрелов'}.</small><span class="cost">${full?'ЗВЕНО УКОМПЛЕКТОВАНО':money(supplyPrice('uav'))+' ↗'}</span>`;b.addEventListener('click',()=>buySupply('uav'));grid.appendChild(b);
 if(S.role!=='fpv'){const m=document.createElement('button');m.className='upgrade';m.dataset.supply='missile';m.disabled=!S.upgrades.evolve||S.missileStock>=8||S.money<supplyPrice('missile');m.innerHTML=`<span class="branch">ДОПОЛНИТЕЛЬНЫЙ БОЕКОМПЛЕКТ / ${S.missileStock} из 8</span><b>Ракетный резерв</b><small>Одна дополнительная ракета к штатному запасу следующей волны. Требуется «Панцирь».</small><span class="cost">${!S.upgrades.evolve?'ТРЕБУЕТСЯ МОДЕРНИЗАЦИЯ':S.missileStock>=8?'РЕЗЕРВ УКОМПЛЕКТОВАН':money(supplyPrice('missile'))+' ↗'}</span>`;m.addEventListener('click',()=>buySupply('missile'));grid.appendChild(m);}
 $('supportHint').textContent=`Подготовлено вылетов: ${S.supportStock} / ${cap}. ${isPlane()?'Аппараты стартуют автоматически на подлёте к базе.':'Аппараты стартуют автоматически и действуют только в следующей волне.'} Вылеты оплачиваются заново.`;
 $('shopTabSupport').textContent='ПОДДЕРЖКА'+(S.supportStock?' · '+S.supportStock:'');
}
function showShopTab(tab) {
  if (isStrike() || opQuad()&&tab==='support' || S.role==='fpv'&&tab==='repair') tab='upgrades';
  S.shopTab=tab;
  for (const [name,button,panel] of [['upgrades','shopTabUpgrades','upgradeGrid'],['repair','shopTabRepair','repairPanel'],['support','shopTabSupport','supportPanel']]) {
    $(button).classList.toggle('active',tab===name);
    $(button).setAttribute('aria-pressed',String(tab===name));
    $(panel).classList.toggle('hidden',tab!==name);
  }
  $('shopTabRepair').classList.toggle('hidden',S.role==='fpv'||isStrike());
  $('shopTabSupport').classList.toggle('hidden',isStrike()||opQuad());
}
function renderUpgrades() {
  const grid=$('upgradeGrid');
  grid.innerHTML='';
  for (const upgrade of upgrades) {
    if(opQuad()&&!['armor','service'].includes(upgrade.id))continue;
    if (upgrade.id==='uav'||upgrade.id==='drive'&&!isStrike()||(S.role==='fpv'||isStrike())&&upgrade.id==='evolve'||isPlane()&&upgrade.id==='repair') continue;
    grid.appendChild(upgradeButton(upgrade));
  }
  $('shopMoney').textContent=money(S.money);
  if (!isStrike()) {
    renderRepairs();
    renderSupportCards();
  }
  showShopTab(S.shopTab);
}
function completeWave() {
  if (S.phase!=='playing') return;
  recordOperationResult(true);
  S.phase='shop';
  input.fire=false;
  exitPointer();
  clearCombat();
  if (S.round===10 || operation.replay) {endGame(true);return;}
  const bonus=isStrike()?440+S.round*24:S.role==='fpv'?250:assets.filter(a=>!a.destroyed).length*90;
  S.money+=bonus;
  S.roundEarned+=bonus;
  S.playerHp=Math.min(S.maxPlayerHp,S.playerHp+(isStrike()?27:12));
  S.ammo=S.maxAmmo;
  S.reload=0;
  checkpoint();
  showWorkshop();
}
function showWorkshop(restored=false) {
  S.phase='shop';
  resetTouchControls();
  setIntelOpen(false);
  exitPointer();
  setStrikePanelVisible();
  $('workshop').classList.remove('hidden');
  for (const id of ['captureHint','mobileControls','reloadWrap']) $(id).classList.add('hidden');
  const attack = isStrike() || S.role==='fpv';
  $('workshopTitle').textContent=restored?'Позиция сохранена.':attack?'Задача выполнена.':'Небо под контролем.';
  $('workshopDescription').textContent=restored?'Операция восстановлена. Подготовьтесь и продолжайте.':
    isStrike()?`${strikeCampaign[S.round-1].title}. Подготовьте машину к следующему заданию.`:
    isPlane()?'Цель поражена. Следующий аппарат готов к вылету.':
    S.role==='fpv'?'Приоритетные объекты уничтожены. Следующая пара отмечена разведкой.':
    'Расчёт получил подкрепление. Выберите улучшения перед следующей атакой.';
  $('roundKills').textContent=pad(S.roundKills);
  $('roundEarned').textContent=money(S.roundEarned);
  $('intactCount').textContent=campaignProgress();
  $('intactLabel').textContent=attack?'ОБЪЕКТОВ УНИЧТОЖЕНО':'ОБЪЕКТОВ СОХРАНЕНО';
  $('nextWaveText').textContent=`${isStrike()?'ЗАДАНИЕ':attack?'ВЫЛЕТ':'ВОЛНА'} ${pad(S.round+1)} · ПРОДОЛЖИТЬ`;
  $('nextWaveNote').textContent=isStrike()?`${strikeCampaign[S.round]?.title||''}. Боезапас будет пополнен.`:
    isPlane()?'Новая цель. Следующий вылет начнётся за 15 км от базы.':
    S.role==='fpv'?'Два новых объекта. Резерв дронов и боекомплект будут пополнены.':
    `Следующая волна: ${4+(S.round+1)*2} целей${S.round+1>=3?' + залп РСЗО':''}. Ремонт и вылеты БПЛА оплачиваются отдельно.`;
  renderUpgrades();
  updateHUD();
  operationWorkshop();
}
function endGame(win,reason='') {
  recordOperationResult(win);
  S.phase='ended';
  S.ended=true;
  resetTouchControls();
  setIntelOpen(false);
  exitPointer();
  clearCombat();
  setStrikePanelVisible();
  for (const id of ['workshop','pause','mobileControls']) $(id).classList.add('hidden');
  $('ending').classList.remove('hidden');
  const attack=isStrike()||S.role==='fpv';
  $('endingKicker').textContent=win?'ОПЕРАЦИЯ «ТИХИЙ ГОРИЗОНТ» / УСПЕХ':'ОПЕРАЦИЯ «ТИХИЙ ГОРИЗОНТ» / ПОТЕРЯ СЕКТОРА';
  $('endingTitle').textContent=win?(isStrike()?'Операция завершена.':attack?'База нейтрализована.':'Рубеж удержан.'):
    isStrike()?'Задание сорвано.':attack?'Связь с аппаратом потеряна.':'Связь с расчётом потеряна.';
  $('endingDescription').textContent=win?(isStrike()?'Все десять заданий на трёх маршрутах выполнены.':
    isPlane()?'Десять приоритетных объектов поражены. Все вылеты завершены.':
    attack?'Двадцать приоритетных объектов уничтожены. Все десять вылетов завершены.':
    'Все десять волн отражены. Сохранённые объекты продолжают работу.'):reason;
  $('endWaves').textContent=`${win?10:S.round-1} / 10`;
  $('endKills').textContent=pad(S.kills);
  $('endObjects').textContent=campaignProgress();
  $('endObjectsLabel').textContent=attack?'ОБЪЕКТОВ УНИЧТОЖЕНО':'ОБЪЕКТОВ СОХРАНЕНО';
  $('endWavesLabel').textContent=isStrike()?'ЗАДАНИЙ ВЫПОЛНЕНО':attack?'ВЫЛЕТОВ ЗАВЕРШЕНО':'ВОЛН ПРОЙДЕНО';
  if(S.campaign==='operations'){
    if(win&&!operation.replay)safeStore(opSaveKey(operation.key),'');
    operationEnding(win);
  }else safeStore('rubezhCheckpoint','');
  AudioFX.burst(1,.3,win?470:110,'tone');
}
function renderAssetRows(){const e=$('assetRows');e.innerHTML='';const list=S.role==='fpv'||isStrike()?S.activeObjectives:assets;for(const a of list){const d=document.createElement('div');d.className='asset-row'+(a.destroyed?' destroyed':'');d.dataset.asset=a.name;const percentage=Math.ceil(a.hp/a.maxHp*100);d.innerHTML=`<span>${a.name}</span><div class="asset-hp"><i style="width:${percentage}%"></i></div><b>${a.destroyed?'×':percentage+'%'}</b>`;e.appendChild(d);}}
function renderAmmo(){const e=$('ammo');e.classList.toggle('red',S.ammo<=S.maxAmmo*.2);e.innerHTML=`${pad(S.ammo)} <small>/ ${S.maxAmmo}</small>`;const bars=$('ammoBars');bars.innerHTML='';const n=Math.min(S.maxAmmo,48);for(let i=0;i<n;i++){const b=document.createElement('i');if(i/n>=S.ammo/S.maxAmmo)b.className='empty';bars.appendChild(b);}S.ammoDirty=false;}
function updateCameraButton() {
  const thirdPerson = S.droneView === 'third';
  const button = $('cameraButton');
  button.textContent = thirdPerson ? '3Л' : '1Л';
  button.setAttribute('aria-pressed', String(thirdPerson));
  button.setAttribute('aria-label', `Камера от ${thirdPerson ? 'третьего' : 'первого'} лица. Переключить (V)`);
}
function configureFlightHUD() {
  $('hud').classList.toggle('civil-duty',opQuad());
  $('mobileControls').classList.toggle('civil-duty',opQuad());
  $('mobileFire').disabled=false;
  const drone = S.role === 'fpv';
  const plane = isPlane();
  const strikeMode = isStrike();
  const profile = plane ? 'plane' : drone ? 'quad' : S.role;
  $('mobileControls').dataset.profile = profile;
  $('hud').dataset.profile = profile;
  $('cameraButton').classList.toggle('hidden',!drone);
  for (const id of ['mobileUp','mobileDown']) $(id).classList.toggle('hidden',!drone);
  for (const id of ['ammo','ammoBars','mobileFire','mobileReload']) $(id).classList.toggle('hidden', plane||strikeMode);
  $('mobileFire').textContent = drone ? 'СБРОС' : 'ОГОНЬ';
  $('mobileFire').setAttribute('aria-label',drone?'Сбросить заряд':'Огонь');
  $('mobileSecondary').classList.toggle('hidden', drone||strikeMode);
  $('joystick').classList.toggle('hidden', plane || strikeMode || S.role === 'aa');
  for (const [id,text,label] of [
    ['mobileUp',plane?'ГАЗ':'↑',plane?'Увеличить скорость':'Набрать высоту'],
    ['mobileDown',plane?'ТОРМОЗ':'↓',plane?'Снизить скорость':'Снизиться']
  ]) {
    $(id).textContent = text;
    $(id).setAttribute('aria-label',label);
  }
  $('flightPanel').classList.toggle('hidden', !plane);
  $('roundVerb').textContent = strikeMode ? 'ЗАДАНИЕ' : drone ? 'ВЫЛЕТ' : 'ВОЛНА';
  $('assetHeading').textContent = drone ? 'ЦЕЛИ ВЫЛЕТА' : 'ЗАЩИЩАЕМАЯ ИНФРАСТРУКТУРА';
  $('threatLabel').textContent = drone||strikeMode ? 'ЦЕЛИ' : 'УГРОЗЫ';
  if (plane) $('controlHint').innerHTML = '<span class="key">A/D</span> КУРС &nbsp; <span class="key">Q/E</span> ВЫСОТА &nbsp; <span class="key">W/S</span> СКОРОСТЬ &nbsp; <span class="key">V</span> КАМЕРА';
  else if (drone) $('controlHint').innerHTML = '<span class="key">WASD</span> ПОЛЁТ &nbsp; <span class="key">Q/E</span> ВЫСОТА &nbsp; <span class="key">ЛКМ</span> СБРОС &nbsp; <span class="key">V</span> КАМЕРА';
  else if (S.role === 'mog') $('controlHint').innerHTML = '<span class="key">WASD</span> ДВИЖЕНИЕ &nbsp; <span class="key">ЛКМ</span> ОГОНЬ &nbsp; <span class="key">R</span> ПЕРЕЗАРЯДКА';
  else $('controlHint').innerHTML = '<span class="key">ЛКМ</span> ОГОНЬ &nbsp; <span class="key">R</span> ПЕРЕЗАРЯДКА &nbsp; <span class="key">F</span> ПРОЖЕКТОРЫ';
  if(opQuad()){
    for(const id of ['ammo','ammoBars','mobileReload'])$(id).classList.add('hidden');
    $('threatLabel').textContent='ЭТАПЫ';
    $('assetHeading').textContent='ЛЁТНАЯ СЛУЖБА';
    $('controlHint').innerHTML='<span class="key">WASD</span> ПОЛЁТ &nbsp; <span class="key">Q/E</span> ВЫСОТА &nbsp; <span class="key">T</span> ДЕЙСТВИЕ &nbsp; <span class="key">V</span> КАМЕРА';
  }
  updateCameraButton();
}
function updateFlightTelemetry() {
  const distance = flight.target && !flight.impacted ? Math.hypot(S.position.x-flight.target.origin.x,S.position.z-flight.target.origin.z) : 0;
  const eta = flightETA(distance,planeThrottle());
  const city=routeCityAt(S.position.z);
  const village=routeVillages.find(place=>Math.abs(place.z-S.position.z)<165);
  $('flightLocation').textContent=(launch.active?'Стартовая база':flight.nearBase?'Подлёт к базе':city?.name||village?.name||'Поля и леса').toUpperCase();
  $('flightDistance').textContent = formatDistance(distance);
  $('flightEta').textContent = flight.impacted ? 'ЦЕЛЬ ПОРАЖЕНА' : `ДО ЦЕЛИ · ~${pad(Math.floor(eta/60))}:${pad(eta%60)}`;
  $('flightProgress').style.width = `${clamp(1-distance/PLANE_DISTANCE,0,1)*100}%`;
  $('flightMotion').textContent = `${Math.round(S.velocity.length()*3.6)} КМ/Ч · ВЫСОТА ${Math.round(S.position.y)} М`;
}
function updateHUD(){
 $('waveNumber').textContent=pad(S.round);const left=opRunning('quad')?quadReadout().stagesLeft:S.role==='fpv'||isStrike()?S.activeObjectives.filter(a=>!a.destroyed).length:S.plan.length-S.spawned+enemies.length+S.salvoRemaining;$('threatCount').textContent=pad(Math.max(0,left));$('killCount').textContent=pad(S.kills);$('moneyCount').textContent=money(S.money);
 const waveTrack=$('waveTrack');if(waveTrack.dataset.round!==String(S.round)){waveTrack.dataset.round=String(S.round);waveTrack.innerHTML=Array.from({length:10},(_,i)=>`<i class="${i<S.round-1?'done':i===S.round-1?'current':''}"></i>`).join('');}$('playerHpBar').style.width=`${S.playerHp/S.maxPlayerHp*100}%`;$('playerHpText').textContent=`${Math.ceil(S.playerHp)} / ${S.maxPlayerHp}`;
 const weapon=S.role==='fpv'?'FPV / ОСКОЛОЧНЫЙ СБРОС':S.role==='mog'?(S.upgrades.evolve?'МОГ / РАКЕТНЫЙ МОДУЛЬ':'МОГ / 12,7 ММ'):(S.upgrades.evolve?'ПАНЦИРЬ / 30 ММ':'ЗУ-23 / 23 ММ');
 if(isStrike())return;
 $('weaponName').textContent=isPlane()?'САМОЛЁТНЫЙ БПЛА':weapon;
 $('mobileSecondary').disabled=!S.upgrades.evolve||S.missiles<=0;
 $('stationLabel').textContent=S.role==='fpv'?`${isPlane()&&!flight.nearBase?`МАРШРУТ ${flight.passed}/${routeSectors.length}`:'БАЗА ПРОТИВНИКА'} / РЕЗЕРВ ${S.droneReserve}`:S.role==='mog'?`МОГ / ${Math.round(S.velocity.length()*3.6)} КМ/Ч`:'ПОЗИЦИЯ 01 / ОБОРОНА';
 $('weaponHint').textContent=isPlane()?'ПОРАЖЕНИЕ ПРИ СТОЛКНОВЕНИИ':`R — ПЕРЕЗАРЯДКА · ${S.reloadTime.toFixed(1).replace('.',',')} С`+(S.upgrades.evolve?` · X: ${S.missiles}`:'');
 $('radarScale').textContent=`РАДИУС ${radarRange()} М`;
 $('supportStatus').classList.toggle('hidden',supports.length===0);
 if(supports.length)$('supportStatus').textContent=`БПЛА В БОЮ: ${supports.length} · БК ${supports.reduce((n,d)=>n+d.ammo,0)} · ${Math.ceil(Math.min(...supports.map(d=>d.life)))} С`;
 if(opQuad()){
   $('weaponName').textContent='ЛЁТНАЯ СЛУЖБА';
   $('stationLabel').textContent='ПОЛЕВАЯ СТАНЦИЯ / РЕЗЕРВ '+S.droneReserve;
   $('weaponHint').textContent='ВЫСОТА '+Math.round(S.position.y-terrainHeight(S.position.x,S.position.z))+' М';
 }else if(isPlane())updateFlightTelemetry();else if(S.ammoDirty)renderAmmo();
}
function placePlaneAt(z) {
  const distance = z - flight.target.origin.z;
  S.position.set(flight.target.origin.x, distance < 700 ? 43 : 62, z);
  flight.previous.copy(S.position);
  S.velocity.set(0, 0, -planeSpeed(distance));
  S.yaw = 0;
  S.pitch = 0;
  flight.lastYaw = 0;
  flight.bank = 0;
  chaseReady = false;
}
function beginPlaneFlight(target) {
  flight.target = target;
  flight.launchZ = target.origin.z + PLANE_DISTANCE;
  flight.checkpointZ = flight.launchZ;
  flight.passed = 0;
  flight.warned = 0;
  flight.nearBase = false;
  flight.impacted = false;
  flight.cityVisits.clear();
  resetRouteAction(flight.launchZ);
  stagePlaneLaunch();
}
function updatePlaneRoute() {
  const sector = routeSectors[flight.passed];
  if (sector && S.position.z <= sector.z + 620 && flight.warned < sector.number) {
    flight.warned = sector.number;
    banner(`УЧАСТОК ПВО ${pad(sector.number)} / ${pad(routeSectors.length)}`, 'Наземные установки на маршруте.', 4.5);
  }
  if (sector && S.position.z <= sector.z - 380) {
    flight.checkpointZ = Math.min(flight.checkpointZ,sector.z-410);
    flight.passed++;
  }
  if (!flight.nearBase && S.position.z - flight.target.origin.z <= 330) {
    flight.nearBase = true;
    for (let index = 0; index < flight.pendingSupport; index++) spawnSupport(index);
    flight.pendingSupport = 0;
    banner('ЦЕЛЬ ВПЕРЕДИ', `${flight.target.name} · направьте аппарат в корпус цели.`, 5);
  }
}
const impactRay = new THREE.Ray();
const impactBox = new THREE.Box3();
function planeContact(start, end) {
  const displacement = end.clone().sub(start);
  const length = displacement.length();
  if (length < .001) return null;
  let contact = null;
  let nearest = length + .001;
  const aboveStart = start.y - terrainHeight(start.x,start.z) - 1.15;
  const aboveEnd = end.y - terrainHeight(end.x,end.z) - 1.15;
  if (aboveEnd<=0) {
    const fraction = clamp(aboveStart / Math.max(.001, aboveStart-aboveEnd), 0, 1);
    nearest = length * fraction;
    contact = {target:null, point:start.clone().lerp(end, fraction)};
  }
  impactRay.set(start, displacement.multiplyScalar(1 / length));
  const buildingDistance=settlementHitDistance(start,end,.7);
  if(buildingDistance<nearest){
    nearest=buildingDistance;
    contact={target:null,point:start.clone().addScaledVector(impactRay.direction,buildingDistance)};
  }
  for (const target of [...(opQuad()?objectives:S.activeObjectives), ...defenders]) {
    if (target.destroyed || target.type === 'defense' && !defensePresent(target)) continue;
    if (Math.abs(target.origin.z - end.z) > length + 18 || Math.abs(target.origin.x - end.x) > length + 13) continue;
    impactBox.copy(target.coverBox).expandByScalar(.7);
    const point = impactBox.containsPoint(start) ? start.clone() : impactRay.intersectBox(impactBox, V());
    if (!point) continue;
    const distance = point.distanceTo(start);
    if (distance < nearest) {
      nearest = distance;
      contact = {target, point};
    }
  }
  return contact;
}
function planeThrottle() {
  const drive = clamp(Number(input.keys.has('KeyW'))-Number(input.keys.has('KeyS'))+input.throttle,-1,1);
  return 1 + drive * (drive<0?.36:.28);
}
function updatePlaneMovement(dt) {
  if (flight.impacted || !flight.target || launch.active) return;
  const keys = input.keys;
  const turn = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
  const climb = Number(keys.has('KeyE')) - Number(keys.has('KeyQ'));
  const remaining = S.position.z - flight.target.origin.z;
  S.yaw -= turn * dt * .58;
  S.yaw = Math.atan2(Math.sin(S.yaw), Math.cos(S.yaw));
  if (!flight.nearBase && remaining > 620) S.yaw = clamp(S.yaw, -1.04, 1.04);
  S.pitch = clamp(S.pitch + climb * dt * .43, -.62, .45);
  const yawChange = Math.atan2(Math.sin(S.yaw - flight.lastYaw), Math.cos(S.yaw - flight.lastYaw));
  flight.bank = lerp(flight.bank, clamp(-yawChange / Math.max(dt,.01) * .35, -.62, .62), Math.min(1, dt * 5));
  flight.lastYaw = S.yaw;
  flight.previous.copy(S.position);
  const desiredVelocity = cameraForward().multiplyScalar(planeSpeed(remaining) * planeThrottle());
  S.velocity.lerp(desiredVelocity, 1 - Math.exp(-dt * (3.3 + S.upgrades.service * .34)));
  S.position.addScaledVector(S.velocity, dt);
  S.position.x = clamp(S.position.x, -265, 265);
  S.position.z = clamp(S.position.z, -660, flight.launchZ + 400);
  S.position.y = Math.min(S.position.y, 178);
  S.fpvDamageCd = Math.max(0, S.fpvDamageCd - dt);
  updatePlaneRoute();
  updateRouteAction(dt);
  const contact = planeContact(flight.previous, S.position);
  if (!contact) return;
  S.position.copy(contact.point);
  if (contact.target) {
    const damage = Math.round((148 + S.velocity.length() * 2.1) * (1 + S.upgrades.power * .19));
    hurtStructure(contact.target, damage);
  }
  loseDrone(Boolean(contact.target));
}
function updateMovement(dt){
 if(isStrike())return;
 const k=input.keys;let x=(k.has('KeyD')?1:0)-(k.has('KeyA')?1:0)+input.stick.x,z=(k.has('KeyS')?1:0)-(k.has('KeyW')?1:0)+input.stick.y;
 if(k.has('ArrowLeft'))S.yaw+=dt*.75;if(k.has('ArrowRight'))S.yaw-=dt*.75;if(k.has('ArrowUp'))S.pitch+=dt*.6;if(k.has('ArrowDown'))S.pitch-=dt*.6;
 if (isPlane()) { updatePlaneMovement(dt); return; }
 S.pitch=clamp(S.pitch,-1.35,1.28);if(S.role==='aa'){S.velocity.set(0,0,0);return;}
 const wish=V(x,0,z);if(wish.length()>1)wish.normalize();wish.applyAxisAngle(V(0,1,0),S.yaw);
 const speed=opQuad()?19*(1+.08*S.upgrades.service):S.role==='fpv'?19:S.upgrades.evolve?18:22;wish.multiplyScalar(speed);
 if(S.role==='fpv')wish.y=((k.has('KeyE')?1:0)-(k.has('KeyQ')?1:0)+input.lift)*10;
 if(S.role==='fpv')flight.previous.copy(S.position);
 S.velocity.lerp(wish,1-Math.exp(-dt*(opQuad()?3.8+.24*S.upgrades.service:S.role==='fpv'?3.8:2.5)));S.position.addScaledVector(S.velocity,dt);
 if(S.role==='mog'){
  S.position.x=clamp(S.position.x,-125,125);S.position.z=clamp(S.position.z,-145,117);S.position.y=3.1+Math.sin(S.clock*14)*Math.min(S.velocity.length()*.0025,.05);
  for(const a of assets){const dx=S.position.x-a.origin.x,dz=S.position.z-a.origin.z,d=Math.hypot(dx,dz);if(d<21&&d>.01){S.position.x=a.origin.x+dx/d*21;S.position.z=a.origin.z+dz/d*21;}}
  pickup.position.set(S.position.x,0,S.position.z-.85);pickup.rotation.y=S.yaw;pickup.userData.slots.pitch.rotation.x=S.pitch;
 }else{
  S.position.x=clamp(S.position.x,-122,122);S.position.z=clamp(S.position.z,-515,-248);S.position.y=clamp(S.position.y,2.5,85);
  S.fpvDamageCd=Math.max(0,S.fpvDamageCd-dt);
  if(S.fpvDamageCd<=0){
    const contact=planeContact(flight.previous,S.position);
    if(contact){
      S.position.copy(contact.point);
      if(contact.target&&!opQuad())hurtStructure(contact.target,200);
      loseDrone(Boolean(contact.target));return;
    }
    if(S.position.y<2.65&&S.velocity.y<-2){
      if(S.velocity.y<=-7.5){loseDrone();return;}
      hurtPlayer(40);
      if(S.phase==='playing'){S.fpvDamageCd=1;S.velocity.y=2;}
    }
  }
 }
}
function updateEnemies(dt){for(const e of [...enemies]){
 e.age+=dt;e.attackCd-=dt;const p=e.model.position;let dir;
 if(e.type==='rocket'){
  const b=e.ballistic,t=clamp(e.age/b.duration,0,1);
  p.copy(b.start).lerp(b.end,t);p.y+=4*b.height*t*(1-t);
  const tangent=b.end.clone().sub(b.start);tangent.y+=4*b.height*(1-2*t);
  e.velocity.copy(tangent).multiplyScalar(1/b.duration);
  poseDepartingRocket(e.model,e.departure,e.age,tangent.normalize());
  updateRocketMotor(e.model,dt);
  if(t>=1){explosion(p.clone(),1.45);if(!e.target.destroyed)hurtStructure(e.target,e.damage);if(enemies.includes(e))removeEnemy(e);if(S.phase!=='playing')return;}continue;
 }
 {
  if(!e.target||e.target.destroyed){const alive=assets.filter(a=>!a.destroyed);if(!alive.length)return;e.target=alive[Math.floor(Math.random()*alive.length)];}
  let supportVictim=null;if(e.type==='fpv'&&e.seed<3.1){let closest=40;for(const d of supports){const dist=p.distanceTo(d.model.position);if(dist<closest){closest=dist;supportVictim=d;}}}
  const aim=supportVictim?supportVictim.model.position:e.type==='fpv'&&e.seed<1.15?S.position:e.target.origin;
  dir=aim.clone().sub(p);const distance=dir.length();if(distance<6||e.age>65){if(e.type==='cruise')explosion(p,1.5);else explodeDrone(p,e.velocity,1.05);if(supportVictim)hurtSupport(supportVictim,e.damage+45);else if(aim===S.position)hurtPlayer(e.damage+8);else hurtStructure(e.target,e.damage);if(enemies.includes(e))removeEnemy(e);if(S.phase!=='playing')return;continue;}
  if(e.type==='loiter')dir.x+=Math.sin(e.age*1.7+e.seed)*Math.min(distance*.12,10);
  if(e.type==='fpv')dir.y+=Math.sin(e.age*3+e.seed)*2;
 }
 dir.normalize();e.velocity=e.velocity||V();e.velocity.copy(dir).multiplyScalar(e.speed);p.addScaledVector(dir,e.speed*dt);e.model.quaternion.setFromUnitVectors(V(0,0,-1),dir);e.model.rotateZ(Math.sin(e.age*2+e.seed)*(e.type==='fpv'?.16:.08));
 spinProps(e.model,dt*75);
 if(e.type==='cruise')updateRocketMotor(e.model,dt);
 }}
function updateProjectiles(dt){const segment=new THREE.Line3(),nearest=V();for(const b of bullets){if(!b.active)continue;b.life-=dt;b.prev.copy(b.pos);b.pos.addScaledVector(b.velocity,dt);b.mesh.position.copy(b.pos);segment.set(b.prev,b.pos);
 if(b.owner==='defense'){
   const distanceSq=projectilePlayerDistanceSq(b.prev,b.pos);
   const hit=distanceSq<(isPlane()?1.8**2:isStrike()?1.55**2:.85**2);
   const blocked=coverDistance(b.prev,b.pos);
   if(blocked<Infinity){
     emit(b.prev.clone().addScaledVector(b.velocity.clone().normalize(),blocked),4,0,.18);
     b.life=0;
   }else if(hit){
     b.life=0;
     hurtPlayer(b.damage);
   }else if(isPlane()&&!b.nearReported&&distanceSq<9.4**2){
     b.nearReported=true;
     showFlightNearMiss(projectileNearest.clone().add(S.position));
   }
   if(b.life<=0||b.pos.y<0){b.active=false;b.mesh.visible=false;}
   if(S.phase!=='playing')return;
   continue;
 }
 let victim=null,along=Infinity;
 for(const e of enemies){segment.closestPointToPoint(e.model.position,true,nearest);const d=nearest.distanceTo(e.model.position);b.near=Math.min(b.near,d);if(d<e.radius+.15){const l=b.prev.distanceTo(nearest);if(l<along){along=l;victim=e;}}}
 if(victim){b.hit=true;hurtEnemy(victim,b.damage||S.damage,b.owner||'player');b.life=0;}
 if(b.life<=0||b.pos.y<0){b.active=false;b.mesh.visible=false;if(b.owner!=='support'&&!b.hit&&b.near<6&&S.clock-S.lastNearMiss>.8&&S.clock-S.hitUntil>.5){feedback('miss','МИМО','КОРРЕКТИРУЙТЕ УПРЕЖДЕНИЕ');S.lastNearMiss=S.clock;}}
 }
 for(const m of [...guided]){m.life-=dt;if(enemies.includes(m.target)){const dir=m.target.model.position.clone().sub(m.mesh.position);if(dir.length()<4){explosion(m.mesh.position.clone(),1.3);hurtEnemy(m.target,250);m.life=0;}else{dir.normalize();m.mesh.position.addScaledVector(dir,dt*95);m.mesh.quaternion.setFromUnitVectors(missileForward,dir);updateRocketMotor(m.mesh,dt);}}else m.life=0;if(m.life<=0){scene.remove(m.mesh);m.mesh.traverse(disposeModelPart);guided.splice(guided.indexOf(m),1);}}
 for(const b of [...bombs]){b.life-=dt;b.velocity.y-=13*dt;b.velocity.x+=env.wind*.06*dt;b.pos.addScaledVector(b.velocity,dt);b.mesh.position.copy(b.pos);b.mesh.rotation.x+=dt*3;if(b.pos.y<.5||b.life<=0)detonateBomb(b);}
}
function clearTransientEffects(){
  resetDroneCrash();
  particles.life.fill(0);
  particles.opacity.fill(0);
  pGeo.instanceCount = 0;
  pBatch.visible = false;
  for(const ring of rings){ring.life=0;ring.m.visible=false;}
  for(const flash of flashLights){flash.life=0;flash.glow.visible=false;flash.l.intensity=0;}
  particles.cursor = 0;
  strikeFires.length = 0;
  muzzleLight.intensity = 0;
}

function updateParticles(dt){
  if(dt<=0 || S.phase==='menu')return;
  if(!isStrike())updateFuelFires(dt);
  const drag=Math.exp(-dt*1.66),fireDrag=Math.exp(-dt*1.20),wind=env.wind;
  const count=Math.min(PARTICLE_COUNT,particles.cursor);
  for(let i=0;i<count;i++){
    if(particles.life[i]<=0)continue;
    particles.life[i]-=dt;
    if(particles.life[i]<=0){
      particles.opacity[i]=0;
      continue;
    }
    const k=i*3,type=particles.type[i],remaining=particles.life[i]/particles.max[i],age=1-remaining;
    particles.pos[k]+=particles.vel[k]*dt;
    particles.pos[k+1]+=particles.vel[k+1]*dt;
    particles.pos[k+2]+=particles.vel[k+2]*dt;
    if(type===1||type===4){
      const soot=type===4;
      particles.size[i]+=dt*(soot?1.23:.83);
      particles.vel[k]+=dt*wind*(soot?.13:.1);
      particles.vel[k+1]+=dt*(soot?.19:.12);
      particles.opacity[i]=Math.min(remaining*(soot?1.21:1.07),age*(soot?6.2:9.5),soot?.75:.59);
    }else if(type===2){
      particles.size[i]+=dt*2.19;
      particles.vel[k]=particles.vel[k]*drag+wind*.045*dt;
      particles.vel[k+1]*=fireDrag;
      particles.vel[k+2]*=drag;
      particles.opacity[i]=Math.min(remaining*.98,age*5.1,.58);
    }else if(type===3){
      particles.size[i]+=dt*(particles.max[i]<.15?.19:1.85);
      particles.vel[k]*=fireDrag;
      particles.vel[k+2]*=fireDrag;
      particles.opacity[i]=Math.min(remaining*1.61,age*13.8,.98);
    }else{
      const chip=type===5;
      particles.vel[k+1]-=dt*(chip?12.1:9.5);
      particles.opacity[i]=Math.min(1,remaining*(chip?3.4:1.67));
      if(particles.pos[k+1]<particles.floor[i]){
        particles.pos[k+1]=particles.floor[i];
        particles.vel[k+1]*=chip?-.24:-.31;
        particles.vel[k]*=.69;particles.vel[k+2]*=.69;
      }
    }
  }
  for(const flash of flashLights){
    flash.life=Math.max(0,flash.life-dt);
    const remaining=flash.life/flash.duration;
    flash.l.intensity=flash.power*remaining**2.6;
    if(!flash.glow.visible)continue;
    flash.glow.visible=remaining>.17;
    flash.glow.material.opacity=.82*remaining**2.2;
    flash.glow.scale.setScalar(flash.glowSize*(1.65-.65*remaining));
  }
  for(const ring of rings){
    if(ring.life<=0)continue;
    ring.life-=dt;
    const t=clamp(1-ring.life/ring.duration,0,1);
    ring.m.scale.setScalar((.38+19.4*(1-(1-t)**1.58))*ring.power);
    ring.m.material.uniforms.age.value=t;
    ring.m.material.uniforms.strength.value=(ring.grounded?.34:.23)*(1-t)**1.65;
    ring.m.visible=ring.life>0;
    if(!ring.grounded)ring.m.quaternion.copy(camera.quaternion);
  }
  muzzleLight.intensity*=Math.exp(-dt*38);
  const structures=isStrike()?[...strikeStructures,...strikePatrols]:[...assets,...objectives,...defenders];
  for(const a of structures){
    if(!a.destroyed)continue;
    a.fireTimer-=dt;
    if(a.fireTimer>0)continue;
    a.fireTimer=.43;
    if(camera.position.distanceToSquared(a.origin)>1000*1000)continue;
    const vent=a.origin.clone().add(V(rnd(-2.8,2.8),-.65,rnd(-2.8,2.8)));
    emit(vent,2,1,.86);
    if((a.fuel||a.type==='refinery'||a.fuelNode)&&!isStrike()){
      const heat=rnd(.86,1.13);
      writeParticle(3,vent.x,vent.y,vent.z,rnd(-.4,.4),rnd(1.7,3.2),rnd(-.4,.4),
        rnd(1.5,2.8),rnd(.55,.89),heat,1,.9);
      writeParticle(4,vent.x,vent.y+.8,vent.z,rnd(-.5,.5),2.3,rnd(-.5,.5),2.6,3.8,.73,.75,.78);
    }
  }
}
function radarRange(){return (isPlane()&&!flight.nearBase?650:220)+S.upgrades.radar*100;}
function drawRadar(){const c=$('radar'),ctx=c.getContext('2d'),r=136,cx=150,cy=150;ctx.clearRect(0,0,300,300);ctx.save();ctx.beginPath();ctx.arc(cx,cy,r,0,TAU);ctx.clip();ctx.fillStyle='rgba(10,25,15,.67)';ctx.fillRect(0,0,300,300);
 ctx.strokeStyle='rgba(177,207,145,.17)';ctx.lineWidth=1;for(let i=1;i<=3;i++){ctx.beginPath();ctx.arc(cx,cy,r*i/3,0,TAU);ctx.stroke();}ctx.beginPath();ctx.moveTo(cx-r,cy);ctx.lineTo(cx+r,cy);ctx.moveTo(cx,cy-r);ctx.lineTo(cx,cy+r);ctx.stroke();
 const sweep=S.clock*.8;ctx.beginPath();ctx.moveTo(cx,cy);ctx.arc(cx,cy,r,sweep-.4,sweep);ctx.closePath();ctx.fillStyle='rgba(185,220,145,.08)';ctx.fill();ctx.beginPath();ctx.moveTo(cx,cy);ctx.lineTo(cx+Math.cos(sweep)*r,cy+Math.sin(sweep)*r);ctx.strokeStyle='rgba(185,220,145,.4)';ctx.stroke();
 const range=radarRange(),cs=Math.cos(S.yaw),sn=Math.sin(S.yaw);
 const point=(p,col,size,triangle=false)=>{const dx=p.x-S.position.x,dz=p.z-S.position.z;let x=(dx*cs-dz*sn)/range*r,y=(dx*sn+dz*cs)/range*r;const len=Math.hypot(x,y);if(len>r-6){x*=((r-6)/len);y*=((r-6)/len);}ctx.fillStyle=col;ctx.beginPath();if(triangle){ctx.moveTo(cx+x,cy+y-5);ctx.lineTo(cx+x-4,cy+y+4);ctx.lineTo(cx+x+4,cy+y+4);ctx.closePath();}else ctx.rect(cx+x-size/2,cy+y-size/2,size,size);ctx.fill();};
 for(const a of S.role==='fpv'?S.activeObjectives:assets)point(a.origin,a.destroyed?'#715144':S.role==='fpv'?'#ffae69':'#bbd78f',7);
 for(const e of enemies)point(e.model.position,e.type==='rocket'?'#ff614b':e.type==='cruise'?'#ff8d65':'#eea879',e.type==='rocket'?8:6,e.type!=='rocket');
 for(const d of supports)point(d.model.position,'#b8ee9a',7,true);
 if(S.role==='fpv'){for(const d of defenders)if(d.active&&!d.destroyed&&d.origin.distanceTo(S.position)<range*1.2)point(d.origin,d.kind==='sam'?'#ff7855':'#e5a260',d.kind==='sam'?8:6);for(const m of hostileMissiles)point(m.pos,'#ff4c41',7,true);for(const h of routeHelicopters)if(h.tracking&&h.model.position.distanceTo(S.position)<range)point(h.model.position,'#ffae77',9,true);}
 ctx.fillStyle='#e5e8cf';ctx.beginPath();ctx.moveTo(150,142);ctx.lineTo(145,156);ctx.lineTo(150,153);ctx.lineTo(155,156);ctx.closePath();ctx.fill();ctx.restore();
 ctx.fillStyle='#a1b78d';ctx.font='12px Courier New';ctx.textAlign='center';ctx.fillText('С',150,13);ctx.fillText('Ю',150,296);ctx.fillText('В',291,154);ctx.fillText('З',9,154);
}
function updateTargetHUD(){if(opQuad()){$('targetData').classList.add('hidden');$('range').textContent='';}const e=opQuad()?null:getAimTarget(.075);let a=null;if(S.role==='fpv'&&!opQuad()){const dir=cameraForward();let angle=.2;for(const o of [...S.activeObjectives,...defenders.filter(d=>defensePresent(d))]){if(o.destroyed||o.origin.distanceTo(S.position)>700)continue;const n=o.origin.clone().sub(S.position).normalize().angleTo(dir);if(n<angle){a=o;angle=n;}}}
 const target=e||a;const box=$('targetData');box.classList.toggle('hidden',!target);if(target){const pos=e?e.model.position:a.origin;const dist=Math.round(pos.distanceTo(S.position));$('targetName').textContent=e?spec[e.type].name:a.name;$('targetHp').style.width=`${Math.max(0,target.hp/target.maxHp)*100}%`;$('targetHpText').textContent=`HP ${Math.max(0,Math.ceil(target.hp))} / ${target.maxHp}`;$('range').textContent=formatDistance(dist).toUpperCase();}else $('range').textContent=S.role==='fpv'&&!isPlane()?`ВЫСОТА ${Math.round(S.position.y)} М`:'';
 const degrees=(Math.round(-S.yaw*180/Math.PI)%360+360)%360;$('bearing').textContent=String(degrees).padStart(3,'0')+'° / '+(S.role==='fpv'?'ВЫЛЕТ':S.role==='mog'?'МОБИЛЬНАЯ ГРУППА':'ОБОРОНА');const dirs=['С','СВ','В','ЮВ','Ю','ЮЗ','З','СЗ'];$('compass').textContent='· · '+dirs[Math.round(degrees/45)%8]+' · ·';
}
function updateObjectiveMarkers() {
  const strikeMarkers = isStrike() && strike.view==='target' && S.phase==='playing';
  if (opQuad() || S.role !== 'fpv' && !strikeMarkers || S.phase === 'menu' || launch.active) {
    objectiveMarkers.forEach(marker=>marker.style.display='none');
    groundMark.visible = false;
    return;
  }
  const forward = camera.getWorldDirection(tempV);
  const xInset = touch ? 48 : 55;
  const top = touch ? Math.min(108,innerHeight*.25) : Math.min(125,innerHeight*.30);
  const bottom = innerHeight - (touch ? Math.min(128,innerHeight*.27) : Math.min(210,innerHeight*.42));
  for (const [index, element] of objectiveMarkers.entries()) {
    const objective = S.activeObjectives[index];
    if (!objective || objective.destroyed) {
      element.style.display = 'none';
      continue;
    }
    const point = isPlane() || strikeMarkers ? objective.coverBox.getCenter(V()) : objective.origin.clone().add(V(0,5,0));
    if (strikeMarkers) point.y = objective.coverBox.max.y+1.2;
    const delta = point.clone().sub(camera.position);
    const front = forward.dot(delta) > 0;
    point.project(camera);
    let x = (point.x*.5+.5)*innerWidth;
    let y = (-point.y*.5+.5)*innerHeight;
    if (!front) {
      x = point.x > 0 ? xInset : innerWidth-xInset;
      y = innerHeight*.44;
    }
    const outside = x<xInset || x>innerWidth-xInset || y<top || y>bottom;
    if (strikeMarkers && (!front || outside)) {
      element.style.display = 'none';
      continue;
    }
    element.style.display = 'block';
    element.style.left = clamp(x,xInset,innerWidth-xInset)+'px';
    element.style.top = clamp(y,top,bottom)+'px';
    element.children[0].textContent = outside || !front ? (x<innerWidth*.5?'‹':'›') : '◇';
    element.children[1].textContent = strikeMarkers ? objective.name :
      objective.name+' · '+formatDistance(objective.origin.distanceTo(S.position)).toUpperCase();
  }
  groundMark.visible = S.role === 'fpv' && S.phase === 'playing' && !isPlane();
  if (groundMark.visible) groundMark.position.copy(bombLandingPoint());
  groundMark.material.opacity = .55+Math.sin(S.clock*4)*.15;
}
function tick(dt){
 const fast=opRunning('plane') && S.phase==='playing' && airTimeScale()>1;
 tickStep(dt);
 if(fast && S.phase==='playing' && airTimeScale()>1){tickStep(dt);return dt*2;}
 return dt;
}
function tickStep(dt){if(S.phase==='crashing'){updateDroneCrash(dt);return;}if(S.phase==='launching'){updateLaunchSequence(dt);return;}if(S.phase!=='playing')return;if(isStrike()){tickStrike(dt);return;}S.clock+=dt;S.waveClock+=dt;S.shotCd=Math.max(0,S.shotCd-dt);S.missileCd=Math.max(0,S.missileCd-dt);if(S.reload>0){S.reload=Math.max(0,S.reload-dt);$('reloadMeter').style.width=`${(1-S.reload/S.reloadTime)*100}%`;if(S.reload===0){S.ammo=S.maxAmmo;S.ammoDirty=true;$('reloadWrap').classList.add('hidden');AudioFX.reload();toast('БОЕКОМПЛЕКТ ГОТОВ',1.2);}}
 updateMovement(dt);if(S.phase!=='playing')return;updateOperationSimulation(dt);if(S.phase!=='playing')return;if(!opQuad()&&(input.fire||input.keys.has('Space')))fire();
 S.spawnTimer-=dt;if(S.spawned<S.plan.length&&S.spawnTimer<=0){spawnEnemy(S.plan[S.spawned++]);S.spawnTimer=Math.max(1.05,3-S.round*.14)+rnd(-.35,.35);}
 updateSalvo(dt);if(!S.eventDone&&S.waveClock>S.eventAt)triggerEvent();updateEnemies(dt);if(S.phase!=='playing')return;updateRouteHelicopters(dt);if(S.phase!=='playing')return;updateDefenses(dt);if(S.phase!=='playing')return;updateSupport(dt);updateProjectiles(dt);
 if(S.phase!=='playing')return;const complete=opQuad()?quadReadout().complete:S.role==='fpv'?S.activeObjectives.every(a=>a.destroyed):(S.spawned>=S.plan.length&&enemies.length===0&&S.salvoDone&&S.salvoRemaining===0);
 if(complete){if(!S.eventDone&&S.role!=='fpv'){triggerEvent();return;}S.roundEnding+=dt;if(S.roundEnding>2)completeWave();}else S.roundEnding=0;
 if(S.clock>S.eventUntil)$('eventBanner').classList.remove('show');if(S.clock>S.toastUntil)$('toast').textContent='';if(S.clock-S.hitUntil>.12)$('crosshair').classList.remove('hit');
 S.hudClock+=dt;if(S.hudClock>.1){S.hudClock=0;updateHUD();updateTargetHUD();if(!touch||intelOpen)drawRadar();}
}
function updatePlayerView(dt, time) {
  if (droneCrash.wreck) {viewDroneCrash();return;}
  if (isStrike()) {updateStrikeView(dt,time);return;}
  if (launch.active) {
    viewPlaneLaunch(dt);
    return;
  }
  const drone = S.role === 'fpv';
  const plane = isPlane();
  camera.near = drone ? .58 : .24;
  const chase = drone && S.droneView === 'third';
  const roll = plane ? flight.bank : drone ? -S.velocity.x * .003 : 0;
  const shake = V(Math.sin(time*53),Math.sin(time*67),Math.cos(time*41)).multiplyScalar(S.shake);
  const forward = cameraForward();
  quadAircraft.visible = chase && !plane;
  planeAircraft.visible = chase && plane && !flight.impacted;
  const aircraft = plane ? planeAircraft : quadAircraft;
  if (aircraft.visible) {
    aircraft.position.copy(S.position);
    aircraft.rotation.set(plane ? S.pitch : S.pitch * .28, S.yaw, roll, 'YXZ');
    spinProps(aircraft,dt*(plane?61:89));
  }
  if (chase) {
    const offset = forward.clone().multiplyScalar(plane ? -planeChaseDistance() : -5.1);
    offset.y += plane ? 3.35 : 2.35;
    if (!chaseReady) chaseOffset.copy(offset);
    else chaseOffset.lerp(offset,1-Math.exp(-dt*8));
    chaseReady = true;
    camera.position.copy(S.position).add(chaseOffset).add(shake);
    camera.position.y = Math.max(1.55,camera.position.y);
    camera.lookAt(S.position.clone().addScaledVector(forward,plane ? 80 : 38));
    camera.fov = plane ? 68 : 73;
  } else {
    chaseReady = false;
    camera.fov = drone ? (plane ? 76 : 82) : S.zoom ? 43 : 65;
    camera.position.copy(S.position).add(shake);
    camera.rotation.set(S.pitch+S.recoil*.17+Math.sin(time*63)*S.shake*.03,S.yaw,roll*(plane?.48:1)+Math.sin(time*45)*S.shake*.025,'YXZ');
  }
  weaponRig.position.set(Math.sin(time*2)*.005,-.63-S.recoil*.3,-.65+S.recoil);
  weaponRig.visible = !drone;
}
function updateFlightScenery() {
  const flying = isPlane() && S.phase !== 'menu';
  const strikeView = isStrike() && S.phase !== 'menu';
  approachWorld.visible = flying;
  world.visible = !strikeView;
  strikeWorld.visible = strikeView;
  for(const city of routeCities)city.group.visible=flying&&Math.abs(camera.position.z-city.centerZ)<2650;
  const shiftZ = flying||strikeView ? camera.position.z : 0;
  const shiftX = strikeView ? camera.position.x : flying ? S.position.x : 0;
  shadowCenter.set(shiftX,0,shiftZ);
  for (const axis of [shadowRight,shadowUp]) {
    const distance = shadowCenter.dot(axis);
    shadowCenter.addScaledVector(axis,Math.round(distance/shadowPixel)*shadowPixel-distance);
  }
  sun.target.position.copy(shadowCenter);
  sun.position.copy(shadowCenter).add(sunOffset);
}
let lastFrame=performance.now(), firstFrame=true;
function animate(now){const rawStep=(now-lastFrame)/1000;observeFrame(rawStep,S.phase==='playing'&&!strike.mapOpen&&!document.hidden);const dt=clamp(rawStep,0,.05);lastFrame=now;ambientTime.t+=dt;const t=ambientTime.t;
 if(fieldCamera.active){renderFieldPhoto(now);requestAnimationFrame(animate);return;}
 if (S.phase==='menu' && !firstFrame) {
  if (viewer.model) renderEquipmentViewer();
  requestAnimationFrame(animate);
  return;
 }
 const elapsed=tick(dt);const effectDt=S.phase==='paused'||strike.mapOpen?0:elapsed;updateParticles(effectDt);AudioFX.update(dt);updateFieldAudio(dt);groundUniforms.uTime.value=t;
 S.recoil=lerp(S.recoil,0,1-Math.exp(-dt*14));S.shake=lerp(S.shake,0,1-Math.exp(-dt*6));
 if(S.phase==='menu'){
  quadAircraft.visible=false;planeAircraft.visible=false;
  camera.near = .38;
  const drift = Math.sin(t*.09)*1.2;
  if (innerWidth < 720 && innerHeight > innerWidth) {
    camera.fov=62;
    camera.position.set(-15+drift,5.2,43);
    camera.lookAt(0,2.3,24);
  } else if (touch && innerHeight < 540) {
    camera.fov=55;
    camera.position.set(-17+drift,6.3,47);
    camera.lookAt(-9,3.2,19);
  } else {
    camera.fov=57;
    camera.position.set(-22+drift,7.3+Math.sin(t*.13)*.3,50);
    camera.lookAt(-7,5,-21);
  }
  weaponRig.visible=false;
  for(let i=0;i<decorative.length;i++){const d=decorative[i];d.position.x=-32+i*37+Math.sin(t*.12+i)*18;d.position.z=-180-i*35-Math.cos(t*.12+i)*12;d.rotation.y=Math.PI*.55+Math.cos(t*.12+i)*.2;d.rotation.z=Math.sin(t*.3+i)*.05;spinProps(d,dt*60);}
 }else updatePlayerView(effectDt,t);
 updateFlightScenery();
 camera.updateProjectionMatrix();updateObjectiveMarkers();updateFlightContacts();positionOperationMarker();
 if(opRunning('aa')&&(S.phase==='playing'||S.phase==='shop'))updateDistrictScene(effectDt);
 const power=opRunning('aa')?districtLightFactor():1;
 for(let i=0;i<searchlights.length;i++){const s=searchlights[i],x=Math.sin(t*.3+i*2)*60;s.target.position.set(x,47+Math.cos(t*.2+i)*15,-80);const start=V(0,2.4,0),end=s.target.position,delta=end.clone().sub(start),length=delta.length();s.cone.position.copy(start).add(end).multiplyScalar(.5);s.cone.quaternion.setFromUnitVectors(V(0,1,0),delta.normalize().negate());s.cone.scale.set(1,length/95,1);s.cone.visible=searchOn&&power>0;s.light.intensity=searchOn?power*(env.time==='night'?160:50):0;s.cone.material.opacity=power*(env.time==='night'?.055:env.weather==='fog'?.065:.022);}
 updateAtmosphere(dt,t);
 const flash=$('killFlash'),damage=$('damageFlash');flash.style.opacity=String(Math.max(0,Number(flash.style.opacity||0)-dt*.8));damage.style.opacity=String(Math.max(0,Number(damage.style.opacity||0)-dt*.7));
 stageParticles();
 updateShadowCadence(now);
 renderer.render(scene,camera);
 if (firstFrame) {
   if (renderer.getContext?.()?.isContextLost()) {
     startup.fail('Браузер прервал запуск 3D. Попробуй перезагрузить страницу.');
     return;
   }
   firstFrame = false;
   startup.ready();
   window.setTimeout(loadPendingTextures,0);
 }
 requestAnimationFrame(animate);
}
let hadLock=false,helpFromMenu=false,intelOpen=false;
function setIntelOpen(open) {
  intelOpen = touch && open;
  $('hud').classList.toggle('intel-open',intelOpen);
  $('intelToggle').setAttribute('aria-expanded',String(intelOpen));
  if (intelOpen) drawRadar();
}
function setMenuSettingsOpen(open) {
  $('fieldSettings').classList.toggle('is-open',open);
  $('menuSettings').setAttribute('aria-expanded',String(open));
}
function capturePointer(){if(touch||isStrike()||S.phase!=='playing'&&S.phase!=='launching')return;if(canvas.requestPointerLock){try{const p=canvas.requestPointerLock();if(p&&p.catch)p.catch(()=>$('captureHint').classList.remove('hidden'));}catch(e){$('captureHint').classList.remove('hidden');}}}
function exitPointer(){if(document.pointerLockElement===canvas&&document.exitPointerLock)document.exitPointerLock();}
let pausedPhase = 'playing';
function pauseGame() {
  if (!['playing','preflight','launching','crashing'].includes(S.phase)) return;
  closeStrikeMap();
  quietFieldAudio();
  pausedPhase = S.phase;
  S.phase = 'paused';
  resetTouchControls();
  setIntelOpen(false);
  input.keys.clear();
  exitPointer();
  helpFromMenu = false;
  $('photoOpen').classList.toggle('hidden',!operation.live||pausedPhase!=='playing');
  $('opPauseBrief').classList.toggle('hidden',!operation.live);
  if(operation.live){
    setOpText('opPauseTitle',opPlan().title);
    setOpText('opPauseText',opPlan().brief);
    writeCriteria('opPauseCriteria',opCriteria(operation.key,S.round),null);
  }
  $('pauseGuide').open = false;
  $('pauseKicker').textContent = 'ОПЕРАЦИЯ ПРИОСТАНОВЛЕНА';
  $('pauseTitle').textContent = 'Пауза.';
  $('resumeButton').children[0].textContent = launch.active ? 'ПРОДОЛЖИТЬ' : 'ВЕРНУТЬСЯ В БОЙ';
  $('backMenuButton').classList.remove('hidden');
  $('pause').classList.remove('hidden');
  updateLaunchPanel();
}
function resumeGame() {
  if (helpFromMenu) {
    $('pause').classList.add('hidden');
    helpFromMenu = false;
    return;
  }
  if (S.phase !== 'paused') return;
  S.phase = pausedPhase;
  $('pause').classList.add('hidden');
  updateLaunchPanel();
  capturePointer();
}
function goMenu() {
  if(fieldCamera.active){fieldCamera.returnToPause=true;closeFieldPhoto();}
  $('photoOpen').classList.add('hidden');
  quietFieldAudio();
  resetActiveOperation();
  $('opPauseBrief').classList.add('hidden');
  S.phase = 'menu';
  launch.active = false;
  resetTouchControls();
  setIntelOpen(false);
  setMenuSettingsOpen(false);
  exitPointer();
  clearCombat();
  clearTransientEffects();
  if (isStrike()) applyEnvironment();
  $('menu').classList.remove('hidden');
  for (const id of ['hud','workshop','pause','ending']) $(id).classList.add('hidden');
  updateLaunchPanel();
  staticTurret.visible = true;
  pickup.visible = true;
  sandbags.visible = true;
  decorative.forEach(d=>d.visible=true);
  weaponRig.visible = false;
  updateDroneMenu();
  refreshSaveButton();
}
// Menu plates are offline renders of these same equipment meshes.
const hangarEquipment = {
  aa:{name:'Спаренная установка',title:'Расчёт ПВО',action:'Занять позицию',
    brief:'Защитите НПЗ, электростанцию, склад и штаб. Между волнами ремонтируйте здания и улучшайте установку.'},
  mlrs:{name:'Реактивная установка',title:'Расчёт РСЗО',action:'К пусковой',
    brief:'Десять заданий на трёх базах. Прикрывайте колонны, ведите разведку и поддерживайте союзников.'},
  heavy:{name:'Тяжёлая пусковая',title:'Расчёт РСЗО',action:'К пусковой',
    brief:'Десять заданий на трёх базах. Прикрывайте колонны, ведите разведку и поддерживайте союзников.'},
  quad:{name:'Квадрокоптер',title:'Пилот БПЛА',action:'Начать вылет',
    brief:'В каждом вылете две цели. Выберите камеру и сложность перед стартом.'},
  plane:{name:'Самолётный БПЛА',title:'Пилот БПЛА',action:'На стартовую базу',
    brief:'Маршрут к цели проходит через три города. Дальность вылета — 15 км.'}
};
function hangarKey() {
  if (S.role === 'fpv') return droneSettings.type;
  if (isStrike()) return strikePreset === 'ballistic' ? 'heavy' : 'mlrs';
  return 'aa';
}
function showHangarEquipment() {
  const key=hangarKey(), entry=hangarEquipment[key], photo=$('hangarImage');
  if (photo.dataset.equipment!==key) {
    photo.src=resources.hangarPictures[key];
    photo.dataset.equipment=key;
  }
  $('equipmentName').textContent=entry.name;
  $('roleTitle').textContent=entry.title;
  $('roleObjective').textContent=entry.brief;
  $('startButton').children[0].textContent=entry.action;
  updateOperationMenu();
}

const viewer = {stage:null,camera:null,model:null,heading:0,tilt:0,zoom:1,radius:1,target:V(),pointers:new Map()};
function setupViewer() {
  const stage=new THREE.Scene();
  stage.background=new THREE.Color(0x20292c);
  stage.environment=reflectionMap('overcast');
  stage.environmentIntensity=.48;
  stage.add(new THREE.HemisphereLight(0xeaf3f8,0x6a6454,1.22));
  const key=new THREE.DirectionalLight(0xfff2df,2.75);
  key.position.set(3.4,6,-3);
  key.castShadow=true;
  key.shadow.mapSize.set(touch?512:1024,touch?512:1024);
  Object.assign(key.shadow.camera,{left:-4,right:4,top:4,bottom:-4,near:.2,far:18});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias=.016;
  const rim=new THREE.DirectionalLight(0xdcecf9,1.15);
  rim.position.set(-3.5,4,3.2);
  stage.add(key,rim);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(80,80),
    new THREE.MeshStandardMaterial({color:0x444640,roughness:.86,metalness:.035}));
  floor.rotation.x=-Math.PI/2;
  floor.receiveShadow=true;
  stage.add(floor);
  viewer.stage=stage;
  viewer.camera=new THREE.PerspectiveCamera(39,1,.025,90);
}

function openEquipmentViewer() {
  if (S.phase!=='menu' || viewer.model) return;
  if (!viewer.stage) setupViewer();
  const key=hangarKey();
  const model=artModel(key);
  prioritiseMaterials([model]);
  if (model.userData.slots.pitch) model.userData.slots.pitch.rotation.x=key==='aa'?.33:.14;
  const box=new THREE.Box3().setFromObject(model);
  const size=box.getSize(V());
  const scale=3.7/Math.max(size.x,size.y,size.z);
  model.scale.setScalar(scale);
  model.position.set(-(box.min.x+box.max.x)*.5*scale,.016-box.min.y*scale,-(box.min.z+box.max.z)*.5*scale);
  viewer.target.set(0,.016+size.y*scale*.49,0);
  viewer.radius=size.length()*scale*.5;
  viewer.heading=key==='aa'?2.05:.76;
  viewer.tilt=key==='quad'||key==='plane'?.41:.25;
  viewer.zoom=1; viewer.model=model; viewer.stage.add(model);
  $('viewerTitle').textContent=hangarEquipment[key].name;
  setMenuSettingsOpen(false);
  $('menu').classList.add('hidden');
  $('equipmentViewer').classList.remove('hidden');
  $('viewerSurface').focus?.({preventScroll:true});
  renderEquipmentViewer();
}

function closeEquipmentViewer() {
  if (!viewer.model) return;
  viewer.stage.remove(viewer.model);
  viewer.model.traverse(disposeModelPart);
  viewer.model=null;
  viewer.pointers.clear();
  $('equipmentViewer').classList.add('hidden');
  $('menu').classList.remove('hidden');
  $('inspectButton').focus?.({preventScroll:true});
}

function renderEquipmentViewer() {
  const lens=viewer.camera;
  lens.aspect=innerWidth/Math.max(1,innerHeight);
  lens.updateProjectionMatrix();
  const vertical=THREE.MathUtils.degToRad(lens.fov*.5);
  const half=Math.min(vertical,Math.atan(Math.tan(vertical)*lens.aspect));
  const distance=viewer.radius*1.12*viewer.zoom/Math.sin(half);
  const horizontal=Math.cos(viewer.tilt)*distance;
  lens.position.set(Math.sin(viewer.heading)*horizontal,viewer.target.y+Math.sin(viewer.tilt)*distance,
    -Math.cos(viewer.heading)*horizontal);
  lens.lookAt(viewer.target);
  const exposure=renderer.toneMappingExposure;
  renderer.toneMappingExposure=1;
  try { renderer.render(viewer.stage,lens); }
  finally { renderer.toneMappingExposure=exposure; }
}

function zoomEquipment(factor) {
  viewer.zoom=clamp(viewer.zoom*factor,.56,1.65);
}
function moveViewerPointer(e) {
  const last=viewer.pointers.get(e.pointerId);
  if (!last) return;
  const next=new THREE.Vector2(e.clientX,e.clientY);
  if (viewer.pointers.size===1) {
    viewer.heading-=(next.x-last.x)*.009;
    viewer.tilt=clamp(viewer.tilt+(next.y-last.y)*.007,.045,1.32);
  } else if(viewer.pointers.size===2) {
    const other=[...viewer.pointers].find(([id])=>id!==e.pointerId)[1];
    const now=other.distanceTo(next), before=other.distanceTo(last);
    if (now>3 && before>3) zoomEquipment(before/now);
  }
  viewer.pointers.set(e.pointerId,next);
  e.preventDefault();
}
function viewerKeyboard(e) {
  if (!viewer.model) return false;
  switch(e.code) {
    case 'Escape': closeEquipmentViewer(); break;
    case 'ArrowLeft': viewer.heading-=.13; break;
    case 'ArrowRight': viewer.heading+=.13; break;
    case 'ArrowUp': viewer.tilt=clamp(viewer.tilt+.08,.045,1.32); break;
    case 'ArrowDown': viewer.tilt=clamp(viewer.tilt-.08,.045,1.32); break;
    case 'Equal': case 'NumpadAdd': zoomEquipment(.88); break;
    case 'Minus': case 'NumpadSubtract': zoomEquipment(1.14); break;
    case 'Tab': {
      const focusable=[$('viewerSurface'),$('viewerClose'),$('viewerFar'),$('viewerNear')];
      const at=focusable.indexOf(document.activeElement);
      focusable[(at+(e.shiftKey?3:1))%4].focus?.();
      break;
    }
    default: return true;
  }
  e.preventDefault(); return true;
}
$('inspectButton').addEventListener('click',openEquipmentViewer);
$('viewerClose').addEventListener('click',closeEquipmentViewer);
$('viewerNear').addEventListener('click',()=>zoomEquipment(.84));
$('viewerFar').addEventListener('click',()=>zoomEquipment(1/.84));
const viewerSurface=$('viewerSurface');
viewerSurface.addEventListener('pointerdown',e=>{
  if (!viewer.model || e.button>0) return;
  viewer.pointers.set(e.pointerId,new THREE.Vector2(e.clientX,e.clientY));
  viewerSurface.setPointerCapture(e.pointerId);
  e.preventDefault();
});
viewerSurface.addEventListener('pointermove',moveViewerPointer);
for (const type of ['pointerup','pointercancel','lostpointercapture']) {
  viewerSurface.addEventListener(type,e=>viewer.pointers.delete(e.pointerId));
}
viewerSurface.addEventListener('wheel',e=>{
  if (!viewer.model) return;
  e.preventDefault();
  zoomEquipment(Math.exp(clamp(e.deltaY,-140,140)*.0017));
},{passive:false});

function updateDroneMenu() {
  const drone = S.role === 'fpv';
  configureStrikeMenu(isStrike());
  $('droneSetup').classList.toggle('hidden', !drone);
  $('menu').classList.toggle('drone-config', drone);
  $('droneTypeSelect').value = droneSettings.type;
  $('droneDifficultySelect').value = droneSettings.difficulty;
  $('droneViewSelect').value = droneSettings.view;
  $('droneDifficultyNote').textContent = DRONE_DIFFICULTIES[droneSettings.difficulty].note;
  showHangarEquipment();
}
function saveDroneSettings(settings) {
  droneSettings = normalizeDroneSettings(settings);
  safeStore('rubezhDroneSettings', JSON.stringify(droneSettings));
  updateDroneMenu();
}
function switchDroneView() {
  if (S.role !== 'fpv' || S.phase !== 'playing' && S.phase !== 'paused') return;
  S.droneView = S.droneView === 'first' ? 'third' : 'first';
  chaseReady = false;
  saveDroneSettings({...droneSettings,view:S.droneView});
  updateCameraButton();
}
function selectRole(role) {
  S.role = role;
  document.querySelectorAll('.role-card').forEach(button => {
    const active = button.dataset.role === role;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  updateDroneMenu();
}
document.querySelectorAll('.role-card').forEach(b=>b.addEventListener('click',()=>selectRole(b.dataset.role)));
document.querySelectorAll('.sound-button').forEach(b=>b.addEventListener('click',()=>{AudioFX.init();AudioFX.toggle();}));
$('startButton').addEventListener('click',()=>{
  const modern=operation.format==='operations',key=careerKey();
  if(modern && !readCheckpoint(key) && careerBest(key).every(Boolean)){showDossier(key);return;}
  startGame(modern && !!readCheckpoint(key));
});$('continueButton').addEventListener('click',()=>startGame(true));
function advanceRound(){
  if(S.phase!=='shop'||S.round>=10)return;
  S.round++;
  startWave();
  capturePointer();
}
$('nextWaveButton').addEventListener('click',advanceRound);
$('planeLaunchButton').addEventListener('click',triggerPlaneLaunch);
bindStrikeControls();
bindStrikeMap();
bindOperations();
bindFieldPhoto();
setGraphicsMode(graphics.mode,false);
$('graphicsMode').addEventListener('change',()=>setGraphicsMode($('graphicsMode').value));
for(const [id,name]of [['shopTabUpgrades','upgrades'],['shopTabRepair','repair'],['shopTabSupport','support']])$(id).addEventListener('click',()=>showShopTab(name));
$('pauseButton').addEventListener('click',pauseGame);$('resumeButton').addEventListener('click',resumeGame);$('backMenuButton').addEventListener('click',goMenu);$('restartButton').addEventListener('click',goMenu);$('captureHint').addEventListener('click',capturePointer);
$('helpButton').addEventListener('click',()=>{helpFromMenu=true;setMenuSettingsOpen(false);$('pauseGuide').open=true;$('pauseKicker').textContent='ПАМЯТКА РАСЧЁТУ';$('pauseTitle').textContent='Управление и задача.';$('resumeButton').children[0].textContent='ПОНЯТНО';$('backMenuButton').classList.add('hidden');$('pause').classList.remove('hidden');});
for(const id of ['timeSelect','weatherSelect','seasonSelect'])$(id).addEventListener('change',applyEnvironment);
for (const id of ['droneTypeSelect','droneDifficultySelect','droneViewSelect']) $(id).addEventListener('change', () => saveDroneSettings({type:$('droneTypeSelect').value,difficulty:$('droneDifficultySelect').value,view:$('droneViewSelect').value}));
$('cameraButton').addEventListener('click',switchDroneView);
$('intelToggle').addEventListener('click',()=>setIntelOpen(!intelOpen));
$('menuSettings').addEventListener('click',()=>setMenuSettingsOpen(!$('fieldSettings').classList.contains('is-open')));
$('closeConditions').addEventListener('click',()=>{ setMenuSettingsOpen(false); $('menuSettings').focus?.(); });
document.addEventListener('keydown',e=>{
  if (fieldPhotoKey(e)||viewerKeyboard(e)) return;
  if (S.phase==='menu' && e.code==='Escape' && $('fieldSettings').classList.contains('is-open')) {
    setMenuSettingsOpen(false); $('menuSettings').focus?.(); return;
  }
  if (strikeMapKey(e)) return;
  if (e.code==='Escape') {
    if (S.phase==='paused'||helpFromMenu) resumeGame();
    else pauseGame();
    return;
  }
  if (S.phase==='preflight'&&e.code==='Space'&&!e.repeat) {
    e.preventDefault();
    triggerPlaneLaunch();
    return;
  }
  if (S.phase!=='playing') return;
  if(operation.live && ['KeyT','KeyY','KeyJ'].includes(e.code)) {
    e.preventDefault();
    if(!e.repeat){
      if(e.code==='KeyJ'){operation.expanded=!operation.expanded;refreshOperationPanel();}
      else operationCommand(e.code==='KeyY');
    }
    return;
  }
  if(opQuad() && e.code==='Space'){
    if(e.target?.matches?.('button'))return;
    e.preventDefault();if(!e.repeat)operationCommand();return;
  }
  if (isStrike()) {
    if (e.target?.matches?.('select,input') || e.code==='Space'&&e.target?.matches?.('button')) return;
    if (STRIKE_DRIVE_KEYS[e.code]) {
      e.preventDefault();
      input.keys.add(e.code);
      return;
    }
    if (e.repeat) return;
    const action = {KeyE:aimStrike,Space:fireStrike,KeyR:reloadStrike,KeyV:switchStrikeView,
      KeyC:toggleStrikeChase,KeyM:openStrikeMap}[e.code];
    if (action) {e.preventDefault();action();}
    return;
  }
  if (['Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.code)) e.preventDefault();
  input.keys.add(e.code);
  if (e.repeat) return;
  if (e.code==='KeyV') switchDroneView();
  if (e.code==='KeyR') reload();
  if (e.code==='KeyX') launchMissile();
  if (e.code==='KeyF') {
    searchOn=!searchOn;
    toast('ПРОЖЕКТОРЫ '+(searchOn?'ВКЛЮЧЕНЫ':'ВЫКЛЮЧЕНЫ'),2);
  }
  if (e.code==='ShiftLeft') S.zoom=true;
});
document.addEventListener('keyup',e=>{input.keys.delete(e.code);if(e.code==='ShiftLeft')S.zoom=false;});
document.addEventListener('pointerlockchange',()=>{const locked=document.pointerLockElement===canvas;$('captureHint').classList.toggle('hidden',locked||touch||S.phase!=='playing');if(!locked&&hadLock&&(S.phase==='playing'||S.phase==='launching'))pauseGame();hadLock=locked;});
document.addEventListener('pointerlockerror',()=>{if(S.phase==='playing'&&!touch){$('captureHint').textContent='УДЕРЖИВАЙТЕ МЫШЬ И ДВИГАЙТЕ ДЛЯ НАВЕДЕНИЯ';$('captureHint').classList.remove('hidden');}});
document.addEventListener('mousemove',e=>{if(S.phase!=='playing'||document.pointerLockElement!==canvas)return;S.yaw-=e.movementX*.0023;S.pitch=clamp(S.pitch-e.movementY*.0023,-1.35,1.28);});
canvas.addEventListener('contextmenu',e=>e.preventDefault());
canvas.addEventListener('pointerdown',e=>{if(S.phase!=='playing'||isStrike())return;AudioFX.init();if(e.pointerType==='touch'){if(input.aimId!==null)return;input.aimId=e.pointerId;input.aimLast={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);return;}if(e.button===2){if(!opQuad())launchMissile();return;}if(opQuad()){if(document.pointerLockElement===canvas)operationCommand();}else input.fire=true;if(document.pointerLockElement!==canvas){input.aimId=e.pointerId;input.aimLast={x:e.clientX,y:e.clientY};capturePointer();}});
canvas.addEventListener('pointermove',e=>{if(S.phase!=='playing'||document.pointerLockElement===canvas||input.aimId!==e.pointerId)return;const dx=e.clientX-input.aimLast.x,dy=e.clientY-input.aimLast.y;S.yaw-=dx*(touch?.004:.003);S.pitch=clamp(S.pitch-dy*(touch?.004:.003),-1.35,1.28);input.aimLast={x:e.clientX,y:e.clientY};});
function releasePointer(event) {
  if (event.pointerId === input.aimId) input.aimId = null;
  if (event.pointerType !== 'touch') input.fire = false;
}
document.addEventListener('pointerup',releasePointer);
document.addEventListener('pointercancel',releasePointer);
canvas.addEventListener('lostpointercapture',releasePointer);
const heldButtons = new Map();
const verticalButtons = { up: false, down: false };

function holdButton(id, setHeld) {
  const button = $(id);
  const clear = event => {
    if (event && heldButtons.get(button)?.pointer !== event.pointerId) return;
    heldButtons.delete(button);
    button.classList.remove('is-held');
    setHeld(false);
  };
  button.addEventListener('pointerdown',event => {
    if (S.phase !== 'playing' || heldButtons.has(button)) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    heldButtons.set(button,{pointer:event.pointerId,clear});
    button.classList.add('is-held');
    setHeld(true);
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) button.addEventListener(type,clear);
}
function setVerticalButton(direction, held) {
  verticalButtons[direction] = held;
  const value = Number(verticalButtons.up) - Number(verticalButtons.down);
  input.lift = isPlane() ? 0 : value;
  input.throttle = isPlane() ? value : 0;
}
holdButton('mobileFire',held=>{if(opQuad()){if(held)operationCommand();}else input.fire=held;});
holdButton('mobileUp',held=>setVerticalButton('up',held));
holdButton('mobileDown',held=>setVerticalButton('down',held));
$('mobileReload').addEventListener('click',reload);
$('mobileSecondary').addEventListener('click',launchMissile);

const stick = $('joystick');
function moveStick(event) {
  const bounds = stick.getBoundingClientRect();
  const radius = bounds.width * .32;
  const x = event.clientX - bounds.left - bounds.width / 2;
  const y = event.clientY - bounds.top - bounds.height / 2;
  const distance = Math.hypot(x,y);
  const span = Math.max(radius,distance,1);
  input.stick.x = x / span;
  input.stick.y = y / span;
  $('joystickKnob').style.transform = `translate(${input.stick.x*radius}px,${input.stick.y*radius}px)`;
}
function resetStick(event) {
  if (event && event.pointerId !== input.stickId) return;
  input.stickId = null;
  input.stick.x = input.stick.y = 0;
  stick.classList.remove('is-held');
  $('joystickKnob').style.transform = 'translate(0,0)';
}
stick.addEventListener('pointerdown',event=>{
  if (S.phase !== 'playing' || input.stickId !== null) return;
  event.preventDefault();
  input.stickId = event.pointerId;
  stick.setPointerCapture(event.pointerId);
  stick.classList.add('is-held');
  moveStick(event);
});
stick.addEventListener('pointermove',event=>{if(event.pointerId===input.stickId)moveStick(event);});
for (const type of ['pointerup','pointercancel','lostpointercapture']) stick.addEventListener(type,resetStick);
function resetTouchControls() {
  for (const {clear} of heldButtons.values()) clear();
  input.fire = false;
  input.aimId = null;
  input.lift = input.throttle = 0;
  resetStrikeTouch();
  resetStick();
}
window.addEventListener('blur',()=>{resetTouchControls();input.keys.clear();pauseGame();});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pauseGame();});
window.addEventListener('resize',()=>{sizeGameBuffer();fitOperatorDeck();camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();pMat.uniforms.screenH.value=innerHeight;});
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault();
  if (firstFrame) {
    startup.fail('Браузер прервал запуск 3D. Попробуй перезагрузить страницу.');
    return;
  }
  pauseGame();
  toast('Графический контекст потерян. Перезагрузите страницу. Пройденные волны сохранены.',20);
});
try{const d=JSON.parse(safeRead('rubezhEnvironment')||'null');if(d){for(const [id,key] of [['timeSelect','time'],['weatherSelect','weather'],['seasonSelect','season']]){const v=d[key];if([...$(id).options].some(o=>o.value===v))$(id).value=v;}}}catch(e){}
batchStatic(world,[...assets.map(a=>a.model),...objectives.map(a=>a.model),...defenders.map(d=>d.root),staticTurret,pickup,...searchlights.map(s=>s.root)]);
for(const a of [...assets,...objectives])batchStatic(a.model);
for(const a of [...assets,...objectives,...defenders])a.coverBox=new THREE.Box3().setFromObject(a.root);
if(safeRead('rubezhSound')==='0')AudioFX.toggle();applyEnvironment();updateDroneMenu();refreshSaveButton();
if(window.__RUBEZH_TEST__)window.__RUBEZH_TEST_API__={S,env,assets,objectives,enemies,bullets,scene,camera,particles,viewer,renderEquipmentViewer,startGame,startWave,spawnEnemy,fire,reload,launchMissile,buyUpgrade,completeWave,killEnemy,hurtEnemy,hurtPlayer,hurtStructure,destroyStructure,updateMovement,updateEnemies,updateProjectiles,updateParticles,applyEnvironment,tick,makeWavePlan,selectRole,goMenu,pauseGame,resumeGame,bombLandingPoint,dropBomb,input,readCheckpoint,supports,bombs,guided,upgrades,upgradePrice,upgradeUnlockRound,weaponStats,buySupply,supplyPrice,repairAsset,repairCost,showShopTab,spawnSupport,updateSupport,hurtSupport,spawnRocket,updateSalvo,defenders,hostileMissiles,resetDefenses,updateDefenses,defenseHasLineOfSight,launchHostileMissile,triggerEvent,flight,routeSectors,approachWorld,quadAircraft,planeAircraft,flightETA,updatePlayerView,updateFlightScenery,saveDroneSettings,switchDroneView,loseDrone,droneCrash,routeCities,routeVillages,routeHelicopters,routeCityAt,planeContact,settlementHitDistance,updateRouteHelicopters,LAND,groundLayout,groundUniforms,groundMat,artPack,artAsset,launch,launchBase,routeAction,updateFlightContacts,contactMarkers,strike,strikeWorld,strikeBases,strikeObjectives,strikeDefenses,strikePatrols,strikePaths,strikeInterceptors,chooseStrikeTarget,aimStrike,fireStrike,reloadStrike,setStrikeProfile,strikeMapPosition,strikeMap,strikeChase,strikeCollapses,strikeCraters,strikeRuins,strikeFires,rings,strikeTouch,strikeRegions,mission:()=>strikeMission,hurtStrikeAlly,operation,operationTracks,setCampaignFormat,careerBest,readOperationCheckpoint,showDossier,closeDossier,selectDossierPage,showDossierTrack,startFromDossier,advanceRound,operationCommand,refreshOperationPanel,opPlan,quadReadout,quadState:()=>quadField,crewReadout,districtReadout,airReadout,airTimeScale,airState:()=>airRun,fieldCamera,showFieldPhoto,closeFieldPhoto,takeFieldPhoto,albumSubject,albumFrame,refreshFieldFrame,readAlbumShot,graphics,setGraphicsMode,observeFrame};
requestAnimationFrame(animate);
};
