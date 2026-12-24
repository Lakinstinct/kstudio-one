export interface ModelSpec {
  id: string;
  /** Bundled file under public/models, or a remote URL (CORS, downloaded on first use and cached). */
  url: string;
  bundled: boolean;
  bytes: number;
  sha256: string;
  size: number | 'flex';
  /** pixel scaling before normalisation */
  scale: 'max' | '255' | 'half';
  mean?: number[];
  std?: number[];
  post: 'minmax' | 'sigmoid' | 'raw';
  outIndex: number;
}
const IMN = { mean: [0.485, 0.456, 0.406], std: [0.229, 0.224, 0.225] };
const HF = 'https://huggingface.co';
export const MODELS: Record<string, ModelSpec> = {
  u2net_human: { id: 'u2net_human', url: `${HF}/tomjackson2023/rembg/resolve/main/u2net_human_seg.onnx`, bundled: false, bytes: 175997641, sha256: '01eb6a29a5c4d8edb30b56adad9bb3a2a0535338e480724a213e0acfd2d1c73c', size: 320, scale: 'max', ...IMN, post: 'minmax', outIndex: 0 },
  u2net: { id: 'u2net', url: `${HF}/tomjackson2023/rembg/resolve/main/u2net.onnx`, bundled: false, bytes: 175997641, sha256: '8d10d2f3bb75ae3b6d527c77944fc5e7dcd94b29809d47a739a7a728a912b491', size: 320, scale: 'max', ...IMN, post: 'minmax', outIndex: 0 },
  isnet: { id: 'isnet', url: `${HF}/fofr/comfyui/resolve/main/rembg/isnet-general-use.onnx`, bundled: false, bytes: 178648008, sha256: '60920e99c45464f2ba57bee2ad08c919a52bbf852739e96947fbb4358c0d964a', size: 1024, scale: '255', mean: [0.5, 0.5, 0.5], std: [1, 1, 1], post: 'minmax', outIndex: 0 },
  modnet_q8: { id: 'modnet_q8', url: 'models/modnet_q8.onnx', bundled: true, bytes: 0, sha256: '', size: 'flex', scale: 'half', post: 'raw', outIndex: 0 },
  modnet_refined: { id: 'modnet_refined', url: 'models/modnet_refined.onnx', bundled: true, bytes: 25970649, sha256: '9432043586ce117dc803fa3841b80fcfba0fe9740d8aeceb30a095d1741ebe6e', size: 512, scale: 'half', post: 'raw', outIndex: 0 },
  birefnet_lite: { id: 'birefnet_lite', url: `${HF}/onnx-community/BiRefNet_lite-ONNX/resolve/main/onnx/model_fp16.onnx`, bundled: false, bytes: 114538221, sha256: 'd39b897ceb16ae654c1731f3dba0cf9b368d9cae74b5a57459b455cc8bfec402', size: 1024, scale: '255', ...IMN, post: 'sigmoid', outIndex: 0 },
  ben2: { id: 'ben2', url: `${HF}/onnx-community/BEN2-ONNX/resolve/main/onnx/model_fp16.onnx`, bundled: false, bytes: 219121675, sha256: 'dfdc25f421f32a0d1268e0f2ff2153d340e8f1d52d3dd16f5dc33c1ce85cedf1', size: 1024, scale: '255', post: 'minmax', outIndex: 0 },
};
