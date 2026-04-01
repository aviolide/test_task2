import { Module } from '@nestjs/common';
import { PrismaModule } from '../../src/prisma/prisma.module';
import { TestDatabaseService } from './test-database.service';

/**
 * Import this module alongside AppModule in test suites.
 * Provides TestDatabaseService for seeding and cleanup.
 *
 * Usage:
 *   const moduleRef = await Test.createTestingModule({
 *     imports: [AppModule, TestDatabaseModule],
 *   }).compile();
 *
 *   const testDb = moduleRef.get(TestDatabaseService);
 *   await testDb.seed();   // beforeAll / beforeEach
 *   await testDb.cleanup(); // afterAll
 */
@Module({
  imports: [PrismaModule],
  providers: [TestDatabaseService],
  exports: [TestDatabaseService],
})
export class TestDatabaseModule {}
