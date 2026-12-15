import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { COURSE_AI_PROVIDER, CourseAiProvider } from './ai-provider';
import { CourseAiController } from './course-ai.controller';
import { CourseAiService } from './course-ai.service';
import { AnthropicProvider } from './providers/anthropic.provider';
import { NoProvider } from './providers/no.provider';
import { SimulatedProvider } from './providers/simulated.provider';

/**
 * COURSE_AI_PROVIDER = none (default) | anthropic | simulated (tests and local demos only; refused in production).
 * Keys come from the environment and stay on the server.
 */
export function createCourseAiProvider(config: ConfigService): CourseAiProvider {
  switch ((config.get<string>('COURSE_AI_PROVIDER') ?? 'none').toLowerCase()) {
    case 'anthropic':
      return new AnthropicProvider({
        apiKey: config.get<string>('COURSE_AI_API_KEY') || undefined,
        model: config.get<string>('COURSE_AI_MODEL') || 'claude-sonnet-5-5',
        baseUrl: config.get<string>('COURSE_AI_BASE_URL') || 'https://api.anthropic.com',
      });
    case 'simulated':
      return new SimulatedProvider(config.get<string>('NODE_ENV'));
    default:
      return new NoProvider();
  }
}

@Module({
  controllers: [CourseAiController],
  providers: [CourseAiService, { provide: COURSE_AI_PROVIDER, inject: [ConfigService], useFactory: createCourseAiProvider }],
})
export class CourseAiModule {}
