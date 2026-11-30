// Static image asset imports (Metro returns an opaque asset id usable as an Image source).
declare module '*.png' {
  const content: number;
  export default content;
}
// Bundled audio (27: the mock DataSource's silent pronunciation clip).
declare module '*.mp3' {
  const content: number;
  export default content;
}
declare module '*.jpg' {
  const content: number;
  export default content;
}
