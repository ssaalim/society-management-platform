import { Module } from '@nestjs/common';
import { AIController } from './ai.controller';
import { AIService } from './ai.service';
import { AssistantService } from './assistant.service';

@Module({
  controllers: [AIController],
  providers: [AIService, AssistantService],
  exports: [AIService],
})
export class AIModule {}
