import { describe, it, expect } from 'vitest';
import execa from 'execa';
import path from 'path';

const CLI_PATH = path.resolve(__dirname, '../dist/rcli.js');

describe('rcli E2E Tests', () => {
  it('should display usage when no arguments are provided', async () => {
    try {
      await execa('node', [CLI_PATH]);
    } catch (error: any) {
      expect(error.exitCode).toBe(1);
      expect(error.stdout).toContain('使用方式: rcli <命令> [参数]');
    }
  });

  it('should run dynamic npm script fallback (e.g., dummy-test)', async () => {
    const { stdout } = await execa('node', [CLI_PATH, 'dummy-test']);
    expect(stdout).toContain('dummy-success');
  });

  it('should fail elegantly for non-existent commands', async () => {
    try {
      await execa('node', [CLI_PATH, 'non-existent-command-123']);
    } catch (error: any) {
      expect(error.exitCode).toBe(1);
      expect(error.stdout).toContain('未找到命令: non-existent-command-123');
    }
  });

  describe('Version Command', () => {
    it('should output the correct version when using -v flag', async () => {
      const { stdout } = await execa('node', [CLI_PATH, '-v']);
      expect(stdout).toMatch(/版本号:.*\d+\.\d+\.\d+/);
    });

    it('should output the correct version when using --version flag', async () => {
      const { stdout } = await execa('node', [CLI_PATH, '--version']);
      // oclif 默认接管了 --version 并输出完整的引擎版本信息
      expect(stdout).toMatch(/@stardev\/rcli\/\d+\.\d+\.\d+/);
    });
  });

  describe('Memory Commands', () => {
    it('memory should display help when no subcommand provided', async () => {
      try {
        await execa('node', [CLI_PATH, 'memory']);
      } catch (error: any) {
        expect(error.stdout).toContain('memory');
      }
    });
  });

  describe('Git Commands', () => {
    it('git:diff-get should display usage when missing arguments', async () => {
      try {
        await execa('node', [CLI_PATH, 'git:diff-get']);
      } catch (error: any) {
        expect(error.exitCode).toBe(1);
        expect(error.stdout).toContain('Missing 1 required arg');
        expect(error.stdout).toContain('commitA');
      }
    });
  });
});
