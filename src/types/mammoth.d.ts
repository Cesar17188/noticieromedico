declare module 'mammoth/mammoth.browser' {
  const mammoth: {
    convertToHtml(
      input: { arrayBuffer: ArrayBuffer },
      options?: Record<string, unknown>,
    ): Promise<{ value: string; messages: { type: string; message: string }[] }>;
    images: {
      imgElement(
        handler: (image: {
          contentType: string;
          read(encoding: 'base64'): Promise<string>;
        }) => Promise<{ src: string }>,
      ): unknown;
    };
  };
  export default mammoth;
}
