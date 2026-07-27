import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';

window.PhoneCaseViewerRuntime = {
  THREE,
  FBXLoader,
  GLTFLoader,
  OBJLoader,
  OrbitControls,
  RoomEnvironment,
  HDRLoader,
  STLLoader,
};
