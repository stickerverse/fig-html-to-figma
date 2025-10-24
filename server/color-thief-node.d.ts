declare module 'color-thief-node' {
  class ColorThief {
    getColor(source: Buffer | string, quality?: number): Promise<[number, number, number]>;
    getPalette(source: Buffer | string, colorCount?: number, quality?: number): Promise<Array<[number, number, number]>>;
  }
  export = ColorThief;
}