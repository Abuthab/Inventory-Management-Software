declare module "*.css";

declare module "*.png" {
  const src: string;
  export default src;
}

declare module "*.txt" {
  const src: string;
  export default src;
}
