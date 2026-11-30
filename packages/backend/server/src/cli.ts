import { basename } from 'node:path';

import { type INestApplicationContext, Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { PrismaClient } from '@prisma/client';
import { Command, CommanderError } from 'commander';

import { CliAppModule } from './data/app';
import { CreateCommand } from './data/commands/create';
import { ImportConfigCommand } from './data/commands/import';
import { RevertCommand, RunCommand } from './data/commands/run';
import {
  type ContextSessionRecoveryBarrierMode,
  executeContextSessionRecoveryBarrier,
} from './models/common/context-session-recovery-barrier';

function getProgramName() {
  return process.env.npm_lifecycle_event ?? basename(process.argv[1] ?? 'cli');
}

async function withCliApp(
  logger: Logger,
  callback: (app: INestApplicationContext) => Promise<void>
) {
  const app = await NestFactory.createApplicationContext(CliAppModule, {
    logger,
    abortOnError: false,
  });

  try {
    await callback(app);
  } finally {
    await app.close();
  }
}

function buildProgram(logger: Logger) {
  const program = new Command();

  program
    .name(getProgramName())
    .description('LocalMind server CLI')
    .showHelpAfterError()
    .showSuggestionAfterError();

  program
    .command('create [name]')
    .description('create a data migration script')
    .action(async name => {
      await withCliApp(logger, async app => {
        await app.get(CreateCommand).execute(name);
      });
    });

  program
    .command('run')
    .description('Run all pending data migrations')
    .action(async () => {
      await withCliApp(logger, async app => {
        await app.get(RunCommand).execute();
      });
    });

  program
    .command('revert [name]')
    .description('Revert one data migration with given name')
    .action(async name => {
      await withCliApp(logger, async app => {
        await app.get(RevertCommand).execute(name);
      });
    });

  program
    .command('import-config [path]')
    .description('import config from a file')
    .action(async path => {
      await withCliApp(logger, async app => {
        await app.get(ImportConfigCommand).execute(path);
      });
    });

  program
    .command('context-session-recovery-barrier <mode>')
    .description('export, verify, or apply the signed recovery barrier')
    .requiredOption('--file <absolute-path>', 'signed barrier file')
    .action(async (mode: string, options: { file: string }) => {
      if (!['export', 'verify', 'apply'].includes(mode)) {
        throw new Error(
          'Recovery barrier mode must be export, verify, or apply'
        );
      }
      const db = new PrismaClient();
      try {
        const result = await executeContextSessionRecoveryBarrier(
          db,
          mode as ContextSessionRecoveryBarrierMode,
          options.file
        );
        process.stdout.write(`${JSON.stringify(result)}\n`);
      } finally {
        await db.$disconnect();
      }
    });

  return program;
}

export async function run() {
  const logger = new Logger('Cli');

  try {
    const program = buildProgram(logger);
    program.exitOverride();

    const argv =
      process.argv.length > 2 ? process.argv : [...process.argv, '--help'];
    await program.parseAsync(argv);
  } catch (error) {
    if (error instanceof CommanderError) {
      process.exitCode = error.exitCode;
      return;
    }

    if (error instanceof Error) {
      logger.error(error.message, error.stack);
    } else {
      logger.error(String(error));
    }
    process.exitCode = 1;
  }
}
