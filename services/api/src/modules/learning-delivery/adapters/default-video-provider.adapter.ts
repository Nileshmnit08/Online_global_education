import { Injectable } from '@nestjs/common';
import {
  VideoPlaybackDescriptor,
  VideoProviderAdapter,
} from '../interfaces/video-provider.interface';

@Injectable()
export class DefaultVideoProviderAdapter implements VideoProviderAdapter {
  readonly providerCode = 'PRIVATE_STREAM';
  readonly supportsSpeedControl = true;
  readonly supportsCaptions = true;

  buildPlaybackDescriptor(input: {
    resourceId: string;
    storageKey: string | null;
    externalUrl: string | null;
    signedUrl: string | null;
    expiresAt: string | null;
    resumePositionSeconds: number;
  }): VideoPlaybackDescriptor {
    if (input.signedUrl) {
      return {
        provider: this.providerCode,
        playbackUrl: input.signedUrl,
        expiresAt: input.expiresAt,
        supportsSpeedControl: true,
        supportsCaptions: true,
        captionsUrl: null,
        resumePositionSeconds: input.resumePositionSeconds,
      };
    }

    return {
      provider: 'EXTERNAL_VIDEO',
      playbackUrl: input.externalUrl ?? '',
      expiresAt: null,
      supportsSpeedControl: false,
      supportsCaptions: false,
      captionsUrl: null,
      resumePositionSeconds: input.resumePositionSeconds,
    };
  }
}
