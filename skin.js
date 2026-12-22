const find = selector => document.querySelector(selector)
const menu = find('#menu')
const toggle = find('.nav-toggle')
function showMenu(open) {
  menu.classList.toggle('open', open)
  toggle.setAttribute('aria-expanded', open)
}
toggle.onclick = () => showMenu(!menu.classList.contains('open'))
document.addEventListener('click', event => {
  if (event.target !== toggle) showMenu(false)
})
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu.classList.contains('open')) {
    showMenu(false)
    toggle.focus()
  }
})

const header = find('header')
const film = find('.film')
function updateHeader() {
  const overIntro = film?.classList.contains("pinned") && film.getBoundingClientRect().bottom >= innerHeight - 5
  header.classList.toggle("scrolled", scrollY > 45 && !overIntro)
}
addEventListener('scroll', updateHeader, {passive:true})
updateHeader()

const reveal = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue
    entry.target.classList.add('visible')
    reveal.unobserve(entry.target)
  }
}, {threshold:0.18})
document.querySelectorAll('main > .life .life-cap,.tile,.wrap>h2,.cta h2,.head h1,.faqs h2').forEach(el => reveal.observe(el))

const reviews = [...document.querySelectorAll('.rev')]
if (reviews.length) {
  const controls = document.createElement('div')
  controls.className = 'controls'
  controls.innerHTML = '<button aria-label="Previous review">←</button><span></span><button aria-label="Next review">→</button>'
  find('.rev-row').after(controls)
  find('.rev-row').setAttribute('aria-live','polite')
  let current = 0
  function change(step) {
    current = (current + step + reviews.length) % reviews.length
    reviews.forEach((review,i) => review.hidden = i !== current)
    controls.children[1].textContent = (current + 1) + ' / ' + reviews.length
  }
  controls.firstChild.onclick = () => change(-1)
  controls.lastChild.onclick = () => change(1)
  change(0)
}

const bag = find('dialog')
let quantity = 0
function renderBag() {
  find('.cart').textContent = 'Bag (' + quantity + ')'
  find('output').textContent = quantity
  find('.item').hidden = !quantity
  find('.total').textContent = quantity ? 'Subtotal　$' + quantity * 38 : 'Your bag is empty.'
}
function restoreBag() {
  try { quantity = Math.max(0, parseInt(localStorage.getItem('halo-quantity'),10) || 0) } catch {}
  renderBag()
}
function adjust(step) {
  quantity = Math.max(0, quantity + step)
  try { localStorage.setItem('halo-quantity',quantity) } catch {}
  renderBag()
  if (!quantity) find('.close').focus()
}
addEventListener('pageshow', restoreBag)
addEventListener('storage', restoreBag)
restoreBag()
find('.cart').onclick = () => bag.showModal()
find('.close').onclick = () => bag.close()
find('.item button').onclick = () => adjust(-1)
find('.item button:last-child').onclick = () => adjust(1)
document.querySelectorAll('.btn').forEach(button => button.onclick = () => {
  adjust(1)
  bag.showModal()
})

// A single sticky viewport keeps the photographs aligned while scrolling.

if (film) {
  const screen = film.querySelector('.screen')
  const scenes = [...screen.querySelectorAll('section')]
  const enabled = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 620px)')
  const clamp = n => Math.max(0, Math.min(1, n))
  const canvas = film.querySelector(".jar")
  let jar
  canvas.addEventListener("webglcontextlost", () => {
    jar = null
    screen.classList.remove("modeled")
  })
  let frame = 0
  let previous = -1

  function paint() {
    frame = 0
    if (!film.classList.contains('pinned')) return
    const distance = film.offsetHeight - screen.offsetHeight
    const progress = clamp(-film.getBoundingClientRect().top / distance)
    if (progress === previous) return
    previous = progress
    const position = progress * 3
    if (jar) {
      canvas.style.opacity = position >= 2 ? 0 : 1
      if (position < 2) jar.draw(position)
    }
    screen.style.setProperty('--progress', progress)
    scenes.forEach((scene, index) => {
      const local = position - index

      const active = local >= 0 && (local < 1 || index === scenes.length - 1)
      scene.style.opacity = local >= 0 ? 1 : 0
      scene.style.setProperty('--scale', 1 + .09 * clamp((local + .3) / 1.6))
      scene.classList.toggle('active', active)
      scene.inert = !active
    })
  }

  function configure() {
    film.classList.toggle('pinned', enabled.matches)
    if (enabled.matches) {
      const limit = screen.clientHeight * (innerWidth <= 800 ? .5 : .94)
      if (scenes.some(scene => scene.querySelector('.buy,.life-cap,.claim div').offsetHeight > limit)) {
        film.classList.remove('pinned')
      }
    }
    if (film.classList.contains('pinned') && window.createHaloJar) {
      try {
        jar ??= window.createHaloJar(canvas)
        if (jar) {
          screen.classList.add('modeled')
          jar.resize()
        }
      } catch (error) {
        screen.classList.remove('modeled')
        jar = null
        console.warn('Using product photography', error)
      }
    }
    updateHeader()
    previous = -1
    if (film.classList.contains('pinned')) paint()
    else scenes.forEach(scene => {
      scene.inert = false
      scene.style.removeProperty('opacity')
      scene.style.removeProperty('--scale')
      scene.classList.remove('active')
    })
  }

  addEventListener('scroll', () => {
    if (!frame) frame = requestAnimationFrame(paint)
  }, {passive:true})
  addEventListener('resize', configure)
  enabled.addEventListener('change', configure)
  document.fonts.ready.then(configure)
  configure()
}
