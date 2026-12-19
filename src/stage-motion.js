import { gsap } from 'gsap'
import { CustomEase } from 'gsap/CustomEase'

gsap.registerPlugin(CustomEase)
const surge = CustomEase.create('surge', '0.16,0.72,0.16,1')

export function createStageMotion({ page, readout, viewport, footer, canvas, settings, reducedMotion }) {
  const buttons = [...footer.children]
  const glyphs = footer.querySelectorAll('svg')
  const piano = [readout, viewport]
  const stage = [...piano, canvas, ...buttons]
  const panelItems = [...settings.querySelectorAll('#settings-title, .controls > *, #piano-help, #visual-help, #alternatives')]
  let transition
  let panelTransition
  let pendingSwap

  function clearStage() {
    transition?.kill()
    transition = undefined
    gsap.set(stage, { clearProps: 'opacity,transform,clipPath' })
  }

  function clearPanel() {
    panelTransition?.kill()
    panelTransition = undefined
    gsap.set([settings, ...panelItems], { clearProps: 'opacity,transform' })
  }

  function arrivePiano(timeline, at = 0) {
    timeline
      .fromTo(readout, { y: 38, scale: 0.91, opacity: 0 }, {
        y: 0, scale: 1, opacity: 1, duration: 0.71, ease: surge, immediateRender: at === 0,
      }, at)
      .fromTo(viewport, { y: 20, opacity: 0, clipPath: 'inset(0 49% 0 49% round 10px)' }, {
        y: 0, opacity: 1, clipPath: 'inset(0 0% 0 0% round 10px)', duration: 0.62, ease: surge, immediateRender: at === 0,
      }, at || 0.07)
    if (at === 0) {
      timeline.fromTo(buttons, { y: 14, opacity: 0, scale: 0.82 }, {
        y: 0, opacity: 1, scale: 1, duration: 0.36, stagger: 0.065,
        ease: 'back.out(1.4)',
      }, 0.22)
    }
  }

  function settle() {
    clearStage()
    pendingSwap?.()
    pendingSwap = undefined
    clearPanel()
    gsap.killTweensOf(glyphs)
    gsap.set(glyphs, { clearProps: 'transform' })
    page.removeAttribute('data-motion-boot')
  }

  return {
    intro() {
      if (!page.hasAttribute('data-motion-boot')) return
      try {
        if (!reducedMotion.matches) {
          transition = gsap.timeline({ paused: true, onComplete: clearStage })
          arrivePiano(transition)
          transition.play()
        }
      } catch {
        clearStage()
      } finally {
        page.removeAttribute('data-motion-boot')
      }
    },
    switchView(toVisual, apply) {
      pendingSwap = undefined
      clearStage()
      if (reducedMotion.matches || document.hidden) {
        apply()
        return
      }

      pendingSwap = apply
      const handoff = 0.19
      transition = gsap.timeline({ onComplete: clearStage, defaults: { overwrite: 'auto' } })
      if (toVisual) {
        transition
          .to(readout, { opacity: 0, scale: 0.9, y: -19, duration: handoff, ease: 'power2.in' }, 0)
          .to(viewport, {
            opacity: 0, y: 12, clipPath: 'inset(0 20% 0 20% round 10px)', duration: handoff, ease: 'power2.in',
          }, 0)
      } else {
        transition.to(canvas, {
          opacity: 0.14, scale: 1.04, clipPath: 'ellipse(55% 2% at 50% 52%)', duration: handoff, ease: 'power2.in',
        }, 0)
      }

      transition.call(() => {
        pendingSwap = undefined
        apply()
      }, [], handoff)

      if (toVisual) {
        transition.fromTo(canvas, { clipPath: 'ellipse(75% 0% at 50% 52%)', opacity: 0.52, scale: 1.08 }, {
          clipPath: 'ellipse(100% 95% at 50% 52%)', opacity: 1, scale: 1,
          duration: 0.78, ease: surge, immediateRender: false,
        }, handoff)
      } else arrivePiano(transition, handoff)
    },
    panel(open) {
      panelTransition?.kill()
      if (reducedMotion.matches) {
        clearPanel()
        return
      }
      panelTransition = gsap.timeline({ onComplete: clearPanel, defaults: { overwrite: 'auto' } })
      if (open) {
        const current = settings.style.opacity ? Number(settings.style.opacity) : 0
        panelTransition
          .fromTo(settings, { opacity: current, scale: current ? gsap.getProperty(settings, 'scaleX') : 0.87, y: 13 }, {
            opacity: 1, scale: 1, y: 0, duration: 0.42, ease: surge,
          }, 0)
          .fromTo(panelItems.filter(item => !item.hidden), { y: 11, opacity: 0 }, {
            y: 0, opacity: 1, duration: 0.27, ease: 'power2.out', stagger: 0.034,
          }, 0.06)
      } else {
        panelTransition.to(settings, { opacity: 0, y: 10, scale: 0.94, duration: 0.22, ease: 'power2.in' })
      }
    },
    press(button) {
      if (reducedMotion.matches) return
      const glyph = button.querySelector('svg')
      gsap.fromTo(glyph, { scale: 0.72, rotation: button.id === 'visual-mode' ? -25 : 34 }, {
        scale: 1, rotation: 0, duration: 0.49, ease: 'back.out(2.1)', overwrite: 'auto', clearProps: 'transform',
      })
    },
    settle,
    cancelSwap() {
      pendingSwap = undefined
      clearStage()
    },
  }
}
