import * as T from 'three'

// Frontier's Poly Haven CC0 albedos. Reuse each image across the entire room.
// Normal and roughness detail below is derived at runtime, not scanned data.
const files = { wood:'wood_planks_dirt', fabric:'leather_white', metal:'metal_plate_02' }
const maps = new Map()
const loads = []

function tile(map, x, y) {
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.repeat.set(x, y)
  map.anisotropy = 4
  map.needsUpdate = true
  return map
}

export function canvasMap(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'), w, h)
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}

function relief(pixels, dim, amount, normal, rough) {
  const n = new Uint8Array(4 * dim * dim), r = new Uint8Array(n.length)
  const clamp = (v) => Math.min(255, Math.max(0, v))
  const mask = dim - 1
  for (let y = 0; y < dim; y++)
    for (let x = 0; x < dim; x++) {
      const i = y * dim + x, j = i * 4
      const dx = pixels[y * dim + ((x - 1) & mask)] - pixels[y * dim + ((x + 1) & mask)]
      const dy = pixels[((y + 1) & mask) * dim + x] - pixels[((y - 1) & mask) * dim + x]
      n[j] = clamp(128 + dx * amount)
      n[j + 1] = clamp(128 + dy * amount)
      n[j + 2] = n[j + 3] = 255
      r[j] = r[j + 1] = r[j + 2] = clamp(228 + (151 - pixels[i]) * 0.68)
      r[j + 3] = 255
    }
  for (const [map, data] of [[normal,n], [rough,r]]) {
    map.image = {data, width: dim, height: dim}
    map.flipY = true
    map.generateMipmaps = true
    map.magFilter = T.LinearFilter
    map.minFilter = T.LinearMipmapLinearFilter
    map.needsUpdate = true
  }
}

function setFor(type) {
  if (maps.has(type)) return maps.get(type)
  const dim = type === 'glass' ? 256 : 1024
  const normal = new T.DataTexture(new Uint8Array([128,128,255,255]),1,1)
  const rough = new T.DataTexture(new Uint8Array([224,224,224,255]),1,1)
  const color = canvasMap(dim, dim, (g) => {
    g.fillStyle = '#ddd4c9'
    g.fillRect(0,0,dim,dim)
  })
  const g = color.image.getContext('2d')
  function draw(img) {
    if (img) g.drawImage(img, 0,0,dim,dim)
    const frame = g.getImageData(0,0,dim,dim)
    const pixels = new Uint8ClampedArray(dim*dim), p = frame.data
    let sum = 0
    let seed = 23337
    for (let i = 0; i < pixels.length; i++) {
      const j = i * 4
      seed = (Math.imul(1664525,seed) + 1013904223) >>> 0
      const thread = (i & 1) === ((i / dim | 0) & 1) ? 7 : -7
      sum += pixels[i] = img ? p[j]*.3 + p[j+1]*.59 + p[j+2]*.11 :
        150 + (seed/4294967296 - .5) * (type === 'glass' ? 12 : 66) + thread
    }
    const mid = sum / pixels.length
    const base = type === 'glass' ? 247 : type === 'wood' ? 190 : 222
    for (let i = 0; i < pixels.length; i++) {
      const lum = pixels[i]
      for (let k=0; k<3; k++) p[4*i+k] = base + (lum-mid) * (type === 'glass' ? .12 : 1.08) +
        (img ? .31 * (p[4*i+k] - lum) : 0)
    }
    g.putImageData(frame,0,0)
    color.needsUpdate = true
    relief(pixels,dim, type === 'glass' ? .09 : type === 'metal' ? .43 : .79, normal,rough)
  }
  if (files[type]) {
    const image = new Image()
    image.src = new URL('./surfaces/'+files[type]+'.jpg', import.meta.url).href
    loads.push(image.decode().then(()=>draw(image)).catch(()=>draw()))
  } else draw()
  const entry = [color, normal, rough]
  maps.set(type,entry)
  return entry
}

export function mapsLoaded() { return Promise.all(loads) }

function repeated(map,x,y) {
  // Copies share Three's Source object, including later image updates.
  const texture = tile(map.clone(),x,y)
  if (map.isDataTexture) {
    texture.flipY = true
    texture.generateMipmaps = true
    texture.magFilter = T.LinearFilter
    texture.minFilter = T.LinearMipmapLinearFilter
  }
  return texture
}

export function surface(type, x=1, y=1) {
  return repeated(setFor(type)[0],x,y)
}

export function finish(type, color, roughness, metalness, x=1, y=1) {
  const [map,normal,rough] = setFor(type).map((m)=>repeated(m,x,y))
  const normalStrength = type === 'metal' ? .22 : type === 'felt' ? .48 : .6
  return new T.MeshStandardMaterial({
    map, color, roughness, metalness, roughnessMap: rough, normalMap: normal,
    normalScale: new T.Vector2(normalStrength, normalStrength),
  })
}

export function feltMaterial() {
  const material = finish('felt',0x836342,.91,0,3,3)
  // The ink, thread and shadow under the quote board share one UV space.
  const weave = material.map
  material.map = canvasMap(2048,2048,(g)=>{
    for (let y=0; y<3; y++) for(let x=0; x<3; x++)
      g.drawImage(weave.image,x*682.67,y*682.67,684,684)
    // CylinderGeometry's top U follows +Z instead of +X.
    g.translate(1024,1024)
    g.rotate(-Math.PI/2)
    const halo = g.createRadialGradient(0,0,610,0,0,1024)
    halo.addColorStop(0,'#34180500')
    halo.addColorStop(.86,'#270c0018')
    halo.addColorStop(1,'#170900a3')
    g.fillStyle = halo
    g.fillRect(-1024,-1024,2048,2048)
    g.shadowBlur = 42
    g.shadowColor = '#190b04'
    g.fillStyle = '#1e130c'
    g.fillRect(-765,-382,1530,764)
    g.shadowBlur = 0
    g.strokeStyle = '#f9e5b5'
    g.lineWidth = 3
    for (const r of [942,954,1001]) {
      g.beginPath()
      g.arc(0,0,r,0,2*Math.PI)
      g.stroke()
    }
    g.fillStyle = '#fff9e4'
    for (let step=0; step<60;step++) {
      g.rotate(Math.PI/30)
      g.save()
      g.translate(0,975)
      g.rotate(Math.PI/4)
      g.fillRect(-8,-8,16,16)
      g.restore()
    }
    g.textAlign = 'center'
    g.font = '48px Rye, Georgia, serif'
    g.fillText('HIGH NOON',0,-558)
    g.fillText('★',-375,-558)
    g.fillText('★',375,-558)
  })
  return material
}

export function spill(s, x, y, z, w, h, alpha = 0.4, dark = false) {
  const map = glow()
  const o = new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({
      map,
      color: dark ? 0 : 0xffad5a,
      transparent: true,
      opacity: alpha,
      blending: dark ? T.NormalBlending : T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  o.rotation.x = -Math.PI / 2
  o.position.set(x, y, z)
  s.add(o)
  return o
}
let mist
function glow() {
  if (mist) return mist
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d'),
    v = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  v.addColorStop(0, '#fff')
  v.addColorStop(0.36, '#ffffff83')
  v.addColorStop(1, '#ffffff00')
  g.fillStyle = v
  g.fillRect(0, 0, 128, 128)
  return (mist = new T.CanvasTexture(c))
}
