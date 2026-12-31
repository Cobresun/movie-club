import { v2 as cloudinary, type UploadApiResponse } from "cloudinary";

import { isDefined } from "../../../lib/checks/checks.js";

class ImageRepository {
  async upload(file: Buffer) {
    const uploadResponse = await new Promise<UploadApiResponse>((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          {
            // The callback reports a failure; the SDK's own promise would reject unhandled.
            disable_promises: true,
            // The member framed the photo themselves when they cropped it, so
            // this only resizes — face-gravity cropping would re-frame it.
            transformation: {
              width: 256,
              height: 256,
              crop: "fill",
            },
          },
          (error, uploadResult) => {
            if (isDefined(uploadResult)) resolve(uploadResult);
            else reject(new Error("Image upload failed", { cause: error }));
          },
        )
        .end(file);
    });

    return {
      url: uploadResponse.secure_url,
      id: uploadResponse.public_id,
    };
  }

  async destroy(id: string): Promise<void> {
    await cloudinary.uploader.destroy(id);
  }
}

const imageRepository = new ImageRepository();

export default imageRepository;
