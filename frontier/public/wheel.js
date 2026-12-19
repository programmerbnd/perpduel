import * as T from 'three'
export function silverWheel(scene, paint, art) {
  const group = new T.Group()
  group.position.set(-8.81, 1.15, 2)
  scene.add(group)
  const metal = new T.MeshStandardMaterial({ color: 0xaaa9a5, metalness: 0.56, roughness: 0.23 })
  function place(geometry, material, y) {
    const o = new T.Mesh(geometry, material)
    o.position.y = y
    group.add(o)
    return o
  }
  const pie = (Math.PI * 2) / 37
  const mat = new T.MeshBasicMaterial({
    map: paint(1024, 1024, (g) => {
      g.translate(512, 512)
      for (let i = 0; i < 37; i++) {
        g.beginPath()
        g.moveTo(0, 0)
        g.arc(0, 0, 512, -pie / 2, pie / 2)
        g.closePath()
        g.fillStyle = i === 0 ? '#888' : i % 2 ? '#eee' : '#111'
        g.fill()
        g.strokeStyle = '#888'
        g.lineWidth = 2
        g.stroke()
        g.fillStyle = i % 2 ? '#111' : '#eee'
        g.textAlign = 'center'
        g.font = 'bold 42px IBM'
        g.save()
        g.translate(444, 0)
        g.rotate(Math.PI / 2)
        g.fillText(i, 0, 14)
        g.restore()
        g.rotate(pie)
      }
    }),
  })
  const disc = place(new T.CircleGeometry(0.69, 148), mat, 0.09)
  disc.rotation.x = -Math.PI / 2
  for (const [r, y, w] of [
    [0.712, 0.116, 0.04],
    [0.5, 0.097, 0.012],
    [0.33, 0.126, 0.023],
    [0.23, 0.155, 0.012],
  ]) {
    const o = place(new T.TorusGeometry(r, w, 9, 80), metal, y)
    o.rotation.x = Math.PI / 2
  }
  place(new T.CylinderGeometry(0.71, 0.735, 0.08, 80), metal, 0.044)
  place(new T.CylinderGeometry(0.075, 0.32, 0.12, 64), new T.MeshStandardMaterial({ color: 0x242424 }), 0.17)
  place(new T.CylinderGeometry(0.03, 0.08, 0.24, 24), metal, 0.302)
  const fin = place(new T.BoxGeometry(0.45, 0.026, 0.048), metal, 0.35)
  const ball = place(new T.SphereGeometry(0.034, 16, 12), new T.MeshBasicMaterial({ color: 0xffffff }), 0.133)
  const cloth = paint(1024, 800, (g) => {
    g.fillStyle = '#282828'
    g.fillRect(0, 0, 1024, 800)
    g.textAlign = 'center'
    g.font = 'bold 50px IBM'
    for (let i = 1; i <= 36; i++) {
      let x = 37 + ((i - 1) % 9) * 106,
        y = 45 + Math.floor((i - 1) / 9) * 123
      g.fillStyle = i % 2 ? '#eee' : '#080808'
      g.fillRect(x, y, 100, 117)
      g.fillStyle = i % 2 ? '#111' : '#eee'
      g.fillText(i, x + 50, y + 76)
    }
    g.fillStyle = g.strokeStyle = '#eee'
    g.lineWidth = 5
    for (const [i, s] of ['BLACK', 'ZERO', 'IVORY'].entries()) {
      g.strokeRect(39 + i * 318, 555, 311, 191)
      g.fillText(s, 192 + i * 318, 669)
    }
  })
  art(-7.19, 1.14, 2, 1.62, 1.43, cloth, 0, true)
  const chips = Array.from({ length: 32 }, (_, i) => {
    const c = new T.Mesh(
      new T.CylinderGeometry(0.068, 0.068, 0.034, 32),
      new T.MeshStandardMaterial({ color: i % 2 ? 0x777777 : 0xeeeeee }),
    )
    scene.add(c)
    return c
  })
  return (t, data) => {
    const { stage, result, players } = data?.wheel || {}
    const angle = stage === 'spin' ? t * 5 : stage === 'result' ? result * pie - Math.PI / 2 : t * 0.3
    disc.rotation.z = angle
    fin.rotation.y = angle
    const a = stage === 'spin' ? -t * 10 : stage === 'result' ? Math.PI / 2 : angle
    ball.position.set(0.4 * Math.cos(a), 0.134, 0.4 * Math.sin(a))
    ball.visible = stage !== 'open'
    const stacks = [0, 0, 0]
    chips.forEach((c, i) => {
      const p = players?.[i]
      c.visible = !!p
      if (p) {
        const k = ['black', 'zero', 'ivory'].indexOf(p.pick)
        c.position.set(-7.69 + 0.5 * k, 1.16 + 0.034 * stacks[k]++, 2.52)
      }
    })
  }
}
