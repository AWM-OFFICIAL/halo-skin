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
function updateHeader() {
  header.classList.toggle('scrolled', scrollY > 45)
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
document.querySelectorAll('.claim div,.life-cap,.tile,.wrap>h2,.cta h2,.head h1,.faqs h2').forEach(el => reveal.observe(el))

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

// Move the outgoing chapter as the following photograph slides over it.
const chapters = [...document.querySelectorAll('.film section')]
const motion = matchMedia('(prefers-reduced-motion: no-preference) and (min-height:740px)')
function updateChapters() {
  if (!motion.matches) return
  const positions = chapters.map(section => section.getBoundingClientRect().top)
  chapters.slice(0,-1).forEach((section,i) => {
    const progress = Math.min(1,Math.max(0,1-positions[i+1]/innerHeight))
    section.style.setProperty('--zoom',1+progress*.12)
    section.style.setProperty('--offset',(-progress*90)+'px')
  })
}
if (chapters.length) {
  addEventListener('scroll', updateChapters, {passive:true})
  addEventListener('resize', updateChapters)
  motion.addEventListener('change', updateChapters)
  updateChapters()
}
