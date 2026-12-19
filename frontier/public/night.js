import * as T from 'three'

// Keep the shader light count fixed. Each flame has a cheap visible core at
// all distances, and the nearest fixtures also light people and wood grain.
export function nightWatch(scene, chimneys, lamps) {
  const sun = scene.children.find((o) => o.isDirectionalLight)
  const sources = lamps.filter((s) => s.position.y < 8).map((s) => s.position.clone())
  for (const sign of [-1, 1]) {
    for (const z of [-20, 0, 20]) sources.push(new T.Vector3(sign * 9, 3.7, z))
    for (const z of [-56, -35, -21, 0, 21, 35, 56]) {
      for (const x of [35.5, 49.5]) sources.push(new T.Vector3(sign * x, 2.85, z))
    }
  }
  for (let i = -2; i <= 2; i++) sources.push(new T.Vector3(i * 6.7 - 7, 3.76, 66))
  sources.push(new T.Vector3(13.45, 3.55, 72), new T.Vector3(-6.6, 1.05, -56.2))
  const pool = Array.from({ length: 4 }, () => new T.PointLight(0xff9f4b, 0, 13, 1.85))
  scene.add(...pool)
  let check = -1,
    lastX = Infinity,
    lastZ = Infinity
  const closest = []
  const wind = smoke(scene, chimneys)
  const cinders = glints(scene)
  return (t, x, z) => {
    // Following the rider keeps shadow texels concentrated near the camera.
    if (Math.abs(x - lastX) > 3 || Math.abs(z - lastZ) > 3) {
      lastX = Math.round(x / 4) * 4
      lastZ = Math.round(z / 4) * 4
      sun.position.set(lastX - 16, 43, lastZ - 35)
      sun.target.position.set(lastX, 0, lastZ)
      check = -1
    }
    if (t >= check) {
      check = t + 0.12
      closest.length = 0
      for (const pos of sources) {
        const d = (x - pos.x) ** 2 + (z - pos.z) ** 2
        if (d > 22 ** 2) continue
        let j = 0
        while (j < closest.length && closest[j].d <= d) j++
        if (j >= pool.length) continue
        closest.splice(j, 0, { pos, d })
        if (closest.length > pool.length) closest.pop()
      }
    }
    pool.forEach((lamp, i) => {
      const source = closest[i]
      if (!source) {
        lamp.intensity = 0
        return
      }
      const { pos, d } = source
      lamp.position.copy(pos)
      const fire = pos.y < 1.5
      const fade = 1 - T.MathUtils.smoothstep(d, 100, 484)
      const flicker = Math.sin(t * 5 + pos.x) + Math.cos(t * 7.31 + pos.z)
      lamp.intensity = fade * (fire ? 32 + 4 * flicker : 25 + 0.86 * flicker)
    })
    wind.value = t
    cinders.value = t
  }
}

// A single camera-facing particle batch. Each chimney has a different phase,
// but all the plumes bend in the same wind. Nothing is allocated per puff.
function smoke(scene, chimneys) {
  const time = { value: 0 }
  const pos = [],
    data = []
  chimneys.forEach(([x, y, z, scale = 1], i) => {
    for (let n = 0; n < 21; n++) {
      pos.push(x, y, z)
      data.push(scale, n / 21, i * 4.97 + n * 1.73)
    }
  })
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('seed', new T.Float32BufferAttribute(data, 3))
  const material = new T.ShaderMaterial({
    uniforms: { time },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float time;
      attribute vec3 seed;
      varying float opacity;
      varying float phase;
      void main(){
        float u=fract(time*.106+seed.y);
        float s=seed.x;
        phase=seed.z+u*3.;
        vec3 p=position;
        p.y+=u*(7.+s);
        p.x+=u*u*7.5+u*.88*sin(phase+time*.45);
        p.z+=u*(cos(phase)+sin(time*.4));
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        gl_PointSize=clamp((.55+u*3.5)*s*500./max(1.,-mv.z),2.,250.);
        opacity=(1.-u)*.135*s*(1.-smoothstep(45.,95.,-mv.z));
      }`,
    fragmentShader: `
      varying float opacity;
      varying float phase;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float r=length(p)+.08*sin(p.x*8.+phase)*cos(p.y*8.);
        float v=1.-smoothstep(.06,.91,r);
        gl_FragColor=vec4(vec3(.64,.72,.83),opacity*v*v);
      }`,
  })
  const plume = new T.Points(geometry, material)
  plume.frustumCulled = false
  scene.add(plume)
  return time
}

// Soft diffraction around the suspended glass bulbs, independent of resolution.
function glints(scene) {
  const positions = [],
    time = { value: 0 }
  for (const z of [-30, -10, 10, 30])
    for (let i = -20; i <= 20; i += 2) positions.push(i * 0.49, 5.43 + 1.69 * (i / 20) ** 2, z)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  scene.add(
    new T.Points(
      geometry,
      new T.ShaderMaterial({
        uniforms: { time },
        transparent: true,
        depthWrite: false,
        blending: T.AdditiveBlending,
        vertexShader: `
      uniform float time;
      varying float alpha;
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        p.z+=.105;
        gl_PointSize=clamp(890./max(1.,-p.z),3.,132.);
        gl_Position=projectionMatrix*p;
        alpha=(.74+.08*sin(time*2.+position.x*23.))*(1.-smoothstep(34.,80.,-p.z));
      }`,
        fragmentShader: `
      varying float alpha;
      void main(){
        vec2 p=2.*gl_PointCoord-1.;
        float k=pow(max(0.,1.-length(p)),4.);
        gl_FragColor=vec4(1.,.51,.145,k*alpha);
      }`,
      }),
    ),
  )
  return time
}
