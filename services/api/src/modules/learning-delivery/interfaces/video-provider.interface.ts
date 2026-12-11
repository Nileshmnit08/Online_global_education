export interface VideoPlaybackDescriptor {
  provider: string;
  playbackUrl: string;
  expiresAt: string | null;
  supportsSpeedControl: boolean;
  supportsCaptions: boolean;
  captionsUrl: string | null;
  resumePositionSeconds: number;
}

export interface VideoProviderAdapter {
  readonly providerCode: string;
  readonly supportsSpeedControl: boolean;
  readonly supportsCaptions: boolean;
  buildPlaybackDescriptor(input: {
    resourceId: string;
    storageKey: string | null;
    externalUrl: string | null;
    signedUrl: string | null;
    expiresAt: string | null;
    resumePositionSeconds: number;
  }): VideoPlaybackDescriptor;
}
