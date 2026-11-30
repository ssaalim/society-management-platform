import { Global, Module } from '@nestjs/common';
import { ResidencyService } from './residency.service';

/** Shared "my flats" and "who lives here" lookups, always scoped to the request's society. */
@Global()
@Module({ providers: [ResidencyService], exports: [ResidencyService] })
export class ResidencyModule {}
