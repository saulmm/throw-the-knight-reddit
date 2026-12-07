/*
 * The Phaser the game ships (vite.config.ts phaserLite, the build only; docs/perf.md load2): Phaser 4's own module
 * entry (node_modules/phaser/src/phaser-esm.js) without the parts the game never uses. The full bundle was half of
 * gameMain.js, all downloaded and evaluated before the first frame. Left out: physics (Arcade and Matter), tilemaps,
 * the namespaces the game never reads (Actions, Curves, Display, DOM, Filters, Structs, Utils, and Geom but the
 * rectangle), and the game objects the game never makes (particles, bitmap text, video, DOM elements, meshes, noise, shaders,
 * shapes but the rectangle, and others). Every namespace the game reads (Phaser.GameObjects.Image, .Text, .Graphics,
 * .Container, .Rectangle, .TileSprite, Phaser.Math.Vector2, Phaser.Geom.Rectangle, the event and mode constants)
 * stays. A game object kind added later must be added here too: its `scene.add.x` is undefined until then.
 * The dev server keeps the full bundle.
 */
require('../../node_modules/phaser/src/polyfills/requestVideoFrame');

var CONST = require('../../node_modules/phaser/src/const');

var GameObjects = {
  Events: require('../../node_modules/phaser/src/gameobjects/events'),
  DisplayList: require('../../node_modules/phaser/src/gameobjects/DisplayList'),
  GameObjectCreator: require('../../node_modules/phaser/src/gameobjects/GameObjectCreator'),
  GameObjectFactory: require('../../node_modules/phaser/src/gameobjects/GameObjectFactory'),
  UpdateList: require('../../node_modules/phaser/src/gameobjects/UpdateList'),
  Components: require('../../node_modules/phaser/src/gameobjects/components'),
  GetCalcMatrix: require('../../node_modules/phaser/src/gameobjects/GetCalcMatrix'),
  BuildGameObject: require('../../node_modules/phaser/src/gameobjects/BuildGameObject'),
  BuildGameObjectAnimation: require('../../node_modules/phaser/src/gameobjects/BuildGameObjectAnimation'),
  GameObject: require('../../node_modules/phaser/src/gameobjects/GameObject'),
  Container: require('../../node_modules/phaser/src/gameobjects/container/Container'),
  Graphics: require('../../node_modules/phaser/src/gameobjects/graphics/Graphics'),
  Image: require('../../node_modules/phaser/src/gameobjects/image/Image'),
  Layer: require('../../node_modules/phaser/src/gameobjects/layer/Layer'),
  Sprite: require('../../node_modules/phaser/src/gameobjects/sprite/Sprite'),
  Text: require('../../node_modules/phaser/src/gameobjects/text/Text'),
  GetTextSize: require('../../node_modules/phaser/src/gameobjects/text/GetTextSize'),
  MeasureText: require('../../node_modules/phaser/src/gameobjects/text/MeasureText'),
  TextStyle: require('../../node_modules/phaser/src/gameobjects/text/TextStyle'),
  TileSprite: require('../../node_modules/phaser/src/gameobjects/tilesprite/TileSprite'),
  Shape: require('../../node_modules/phaser/src/gameobjects/shape/Shape'),
  Rectangle: require('../../node_modules/phaser/src/gameobjects/shape/rectangle/Rectangle'),
  Factories: {
    Container: require('../../node_modules/phaser/src/gameobjects/container/ContainerFactory'),
    Graphics: require('../../node_modules/phaser/src/gameobjects/graphics/GraphicsFactory'),
    Image: require('../../node_modules/phaser/src/gameobjects/image/ImageFactory'),
    Layer: require('../../node_modules/phaser/src/gameobjects/layer/LayerFactory'),
    Sprite: require('../../node_modules/phaser/src/gameobjects/sprite/SpriteFactory'),
    Text: require('../../node_modules/phaser/src/gameobjects/text/TextFactory'),
    TileSprite: require('../../node_modules/phaser/src/gameobjects/tilesprite/TileSpriteFactory'),
    Rectangle: require('../../node_modules/phaser/src/gameobjects/shape/rectangle/RectangleFactory'),
  },
  Creators: {
    Container: require('../../node_modules/phaser/src/gameobjects/container/ContainerCreator'),
    Graphics: require('../../node_modules/phaser/src/gameobjects/graphics/GraphicsCreator'),
    Image: require('../../node_modules/phaser/src/gameobjects/image/ImageCreator'),
    Layer: require('../../node_modules/phaser/src/gameobjects/layer/LayerCreator'),
    Sprite: require('../../node_modules/phaser/src/gameobjects/sprite/SpriteCreator'),
    Text: require('../../node_modules/phaser/src/gameobjects/text/TextCreator'),
    TileSprite: require('../../node_modules/phaser/src/gameobjects/tilesprite/TileSpriteCreator'),
  },
  // The scene's default plugins list LightsPlugin (plugins/DefaultPlugins.js).
  Light: require('../../node_modules/phaser/src/gameobjects/lights/Light'),
  LightsManager: require('../../node_modules/phaser/src/gameobjects/lights/LightsManager'),
  LightsPlugin: require('../../node_modules/phaser/src/gameobjects/lights/LightsPlugin'),
};

module.exports = {
  Animations: require('../../node_modules/phaser/src/animations'),
  BlendModes: require('../../node_modules/phaser/src/renderer/BlendModes'),
  Cache: require('../../node_modules/phaser/src/cache'),
  Cameras: require('../../node_modules/phaser/src/cameras'),
  Core: require('../../node_modules/phaser/src/core'),
  Class: require('../../node_modules/phaser/src/utils/Class'),
  Data: require('../../node_modules/phaser/src/data'),
  Events: require('../../node_modules/phaser/src/events'),
  Game: require('../../node_modules/phaser/src/core/Game'),
  GameObjects: GameObjects,
  // The game reads only Phaser.Geom.Rectangle; Phaser's own modules require the shapes they use directly.
  Geom: { Rectangle: require('../../node_modules/phaser/src/geom/rectangle') },
  Input: require('../../node_modules/phaser/src/input'),
  Loader: require('../../node_modules/phaser/src/loader'),
  Math: require('../../node_modules/phaser/src/math'),
  Plugins: require('../../node_modules/phaser/src/plugins'),
  Renderer: require('../../node_modules/phaser/src/renderer'),
  Scale: require('../../node_modules/phaser/src/scale'),
  ScaleModes: require('../../node_modules/phaser/src/renderer/ScaleModes'),
  Scene: require('../../node_modules/phaser/src/scene/Scene'),
  Scenes: require('../../node_modules/phaser/src/scene'),
  Sound: require('../../node_modules/phaser/src/sound'),
  Textures: require('../../node_modules/phaser/src/textures'),
  Time: require('../../node_modules/phaser/src/time'),
  TintModes: require('../../node_modules/phaser/src/renderer/TintModes'),
  Tweens: require('../../node_modules/phaser/src/tweens'),
  VERSION: CONST.VERSION,
  LOG_VERSION: CONST.LOG_VERSION,
  AUTO: CONST.AUTO,
  CANVAS: CONST.CANVAS,
  WEBGL: CONST.WEBGL,
  HEADLESS: CONST.HEADLESS,
  FOREVER: CONST.FOREVER,
  NONE: CONST.NONE,
  LEFT: CONST.LEFT,
  RIGHT: CONST.RIGHT,
  UP: CONST.UP,
  DOWN: CONST.DOWN,
};
