declare module "pdfmake/build/pdfmake" {
  const pdfMake: Record<string, unknown>;
  export default pdfMake;
}

declare module "pdfmake/build/vfs_fonts" {
  const vfsFonts: Record<string, string> | { pdfMake?: { vfs: Record<string, string> } };
  export default vfsFonts;
}
