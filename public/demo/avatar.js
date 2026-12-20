// The 3D speaker. The mouth follows the loudness of the voice; gestures are animations stored in the model.
import { AmbientLight, AnimationMixer, Timer, DirectionalLight, PerspectiveCamera, Scene, WebGLRenderer, GLTFLoader } from '/vendor/three.js';

const still = matchMedia('(prefers-reduced-motion: reduce)');

/** Returns { gesture(name), rest() }. `loudness()` gives 0 to 1 and is read on every frame. */
export async function createAvatar(box, loudness) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true });
  const gltf = await new GLTFLoader().loadAsync('/demo/avatar.glb');
  const scene = new Scene(), camera = new PerspectiveCamera(30, 1, 0.1, 100), model = gltf.scene;
  scene.add(new AmbientLight(0xffffff, 2.4));
  const sun = new DirectionalLight(0xffffff, 1.2);
  sun.position.set(2, 3, 5);
  scene.add(sun, model);
  model.traverse((o) => {
    if (/^(Plane|Press_me)/.test(o.name)) o.visible = false;
    if (o.isMesh) o.frustumCulled = false;
    if (o.material?.name === 'Glass') Object.assign(o.material, { transparent: true, opacity: 0.3 });
  });
  renderer.domElement.setAttribute('aria-hidden', 'true');
  box.replaceChildren(renderer.domElement);

  const mixer = new AnimationMixer(model), clips = Object.fromEntries(gltf.animations.map((c) => [c.name, c]));
  const idle = mixer.clipAction(clips.Idle).play();
  if (clips.Blinking) mixer.clipAction(clips.Blinking).play();

  // Take the "open" pose of every mouth bone from the model's own talking animation.
  const mouth = [];
  for (const track of clips.Mouth?.tracks ?? []) {
    const [node, prop] = track.name.split('.'), size = track.getValueSize(), v = track.values;
    const bone = model.getObjectByName(node);
    if (!bone || !/jaw|lip|tongue/i.test(node) || !['quaternion', 'position'].includes(prop)) continue;
    let far = 0, at = 0;
    for (let i = size; i < v.length; i += size) {
      let d = 0;
      for (let k = 0; k < size; k++) d += (v[i + k] - v[k]) ** 2;
      if (d > far) { far = d; at = i; }
    }
    if (far > 1e-7) mouth.push({ bone, prop, open: bone[prop].clone().fromArray(v, at) });
  }

  // Look at the head and shoulders from the front.
  camera.position.set(0, 0.8, 2.15);
  camera.lookAt(0, 0.76, 0);
  let current = null, open = 0;
  const rest = () => { if (current) { current.fadeOut(0.5); idle.reset().fadeIn(0.5).play(); current = null; } };
  mixer.addEventListener('finished', rest);

  const size = () => {
    const { clientWidth: w, clientHeight: h } = box;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  new ResizeObserver(size).observe(box);
  size();

  const timer = new Timer();
  renderer.setAnimationLoop((now) => {
    timer.update(now);
    const dt = Math.min(timer.getDelta(), 0.1);
    mixer.update(still.matches ? 0 : dt);
    const goal = loudness();
    open += (goal - open) * Math.min(1, dt * (goal > open ? 28 : 16));
    if (open > 0.01) for (const m of mouth) m.prop === 'quaternion' ? m.bone.quaternion.slerp(m.open, open) : m.bone.position.lerp(m.open, open);
    renderer.render(scene, camera);
  });

  return {
    camera, model, mouth,
    rest,
    gesture(name) {
      if (!clips[name] || still.matches) return;
      const next = mixer.clipAction(clips[name]);
      if (next === current) return;
      (current ?? idle).fadeOut(0.5);
      next.reset().setLoop(2200, 1).fadeIn(0.5).play();
      current = next;
    },
  };
}
