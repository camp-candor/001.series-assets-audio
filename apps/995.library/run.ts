/* eslint-disable */
import 'dotenv/config'
import { program } from 'commander'
import { exec as execCb } from 'child_process'
import { promisify } from 'util'
import path from 'path'
import fs from 'fs'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)
const exec = promisify(execCb)

// 1. Setup CLI
program
    .option('--first')
    .option('-t, --separator <char>')
    .option('--boot-switchboard')
    .option('--headless')
program.parse(process.argv)
const options = program.opts()

export interface PackageTerminalMetadata {
    name: string
    globalKey: string
    menuTitle: string
    menuDesc: string
    targetDir: string
}

/**
 * Sweeps packages/ for valid TypeScript packages and extracts Schema-Driven metadata.
 */
export const getExistingPackages = (): PackageTerminalMetadata[] => {
    const packagesDir = path.resolve(import.meta.dirname, '../../packages')
    if (!fs.existsSync(packagesDir)) return []

    const entries = fs.readdirSync(packagesDir, { withFileTypes: true })
    const results: PackageTerminalMetadata[] = []

    for (const entry of entries) {
        if (!entry.isDirectory() || entry.name === 'dist') continue
        const targetDir = path.join(packagesDir, entry.name)
        const tsconfigPath = path.join(targetDir, 'tsconfig.json')
        if (!fs.existsSync(tsconfigPath)) continue

        const pkgJsonPath = path.join(targetDir, 'package.json')
        let terminalMeta: any = null

        if (fs.existsSync(pkgJsonPath)) {
            try {
                const pkgJson = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'))
                if (pkgJson.terminal) {
                    terminalMeta = pkgJson.terminal
                }
            } catch {
                // Ignore parse errors on intermediate files
            }
        }

        if (terminalMeta && terminalMeta.globalKey && terminalMeta.menuTitle) {
            results.push({
                name: entry.name,
                globalKey: terminalMeta.globalKey,
                menuTitle: terminalMeta.menuTitle,
                menuDesc:
                    terminalMeta.menuDesc ||
                    `Open ${entry.name} management console.`,
                targetDir,
            })
        } else {
            // Heuristic Fallback
            const domain = entry.name.includes('.')
                ? entry.name.split('.').slice(1).join('.')
                : entry.name
            const upper = domain.toUpperCase()
            results.push({
                name: entry.name,
                globalKey: upper,
                menuTitle: `${upper} MENU`,
                menuDesc: `Open the ${domain} menu\nto manage ${domain}.`,
                targetDir,
            })
        }
    }

    return results
}

const getRootIdentity = () => {
    let curr = process.cwd()
    while (curr && curr !== path.dirname(curr)) {
        const pkgPath = path.join(curr, 'package.json')
        if (fs.existsSync(pkgPath)) {
            try {
                const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
                if (pkg.workspaces || fs.existsSync(path.join(curr, '.git'))) {
                    const rawName =
                        pkg.name || path.basename(curr) || '995.library'
                    const name = String(rawName).replace(/^@[^/]+\//, '').trim()
                    const rawVersion = pkg.version
                        ? String(pkg.version).replace(/^v/, '')
                        : '0.1.0'
                    const version = `v${rawVersion}`
                    return { name, version, titleBanner: `${name} ${version}` }
                }
            } catch {}
        }
        curr = path.dirname(curr)
    }
    return {
        name: '995.library',
        version: 'v0.1.0',
        titleBanner: '995.library v0.1.0',
    }
}

const HUD_CONSOLE = 'cns01'
const DEFAULT_QUOTA_CEILING_BYTES = 4294967296
const BYTES_PER_GB = 1024 ** 3

const formatStorageHudLines = (
    usedBytes: number,
    ceilingBytes: number = DEFAULT_QUOTA_CEILING_BYTES,
): string[] => {
    const safeCeiling =
        Number.isFinite(ceilingBytes) && ceilingBytes > 0
            ? ceilingBytes
            : DEFAULT_QUOTA_CEILING_BYTES
    const safeBytes = Math.max(0, Number.isFinite(usedBytes) ? usedBytes : 0)
    const usedGb = safeBytes / BYTES_PER_GB
    const leftBytes = Math.max(0, safeCeiling - safeBytes)
    const leftGb = leftBytes / BYTES_PER_GB
    const usedPct = Math.min(100, Math.max(0, (safeBytes / safeCeiling) * 100))
    const leftPct = Math.max(0, 100 - usedPct)
    const ceilingGb = Math.round(safeCeiling / BYTES_PER_GB)

    return [
        'STORAGE STATUS',
        `Used: ${usedGb.toFixed(2)} GB (${usedPct.toFixed(2)}% of ${ceilingGb} GB)`,
        `Left: ${leftGb.toFixed(2)} GB (${leftPct.toFixed(2)}% free)`,
    ]
}

const findSweeperAction = (pkgDistPath: string): string | null => {
    try {
        const entries = fs.readdirSync(pkgDistPath, { withFileTypes: true })
        for (const entry of entries) {
            if (!entry.isDirectory() || !entry.name.startsWith('00.')) continue
            const unitDir = path.join(pkgDistPath, entry.name)
            const files = fs.readdirSync(unitDir)
            for (const file of files) {
                if (!file.endsWith('.action.js') && !file.endsWith('.action.ts')) {
                    continue
                }
                const mod = require(path.join(unitDir, file))
                if (typeof mod?.SWEEP_STORAGE_QUOTAS === 'string') {
                    return mod.SWEEP_STORAGE_QUOTAS
                }
            }
        }
    } catch {
        // Ignore packages without a 00.*.unit action module
    }
    return null
}

const resolvePkgDistPath = (pkg: PackageTerminalMetadata): string => {
    const sharedDist = path.resolve(
        import.meta.dirname,
        `../../packages/dist/${pkg.name}`,
    )
    if (fs.existsSync(sharedDist)) return sharedDist
    const localDist = path.resolve(
        import.meta.dirname,
        `../../packages/${pkg.name}/dist`,
    )
    if (fs.existsSync(localDist)) return localDist
    return pkg.targetDir
}

const mountRootStorageHud = async (
    LIBRARY: any,
    CONSOLE_ACTION_LIBRARY: any,
    existingPackages: PackageTerminalMetadata[],
    repoRoot: string,
) => {
    try {
        const gridBit = await LIBRARY.hunt('[Grid action] Update Grid', {
            x: 0,
            y: 0,
            xSpan: 4,
            ySpan: 4,
        })
        await LIBRARY.hunt('[Write action] Write Console', {
            idx: HUD_CONSOLE,
            src: '',
            dat: { net: gridBit?.grdBit?.dat, src: 'alligator0' },
        })

        let usedBytes = 0
        let ceilingBytes = DEFAULT_QUOTA_CEILING_BYTES

        for (const candidate of existingPackages) {
            const pivot = (global as any).PIVOTS?.[candidate.name]
            if (!pivot?.hunt) continue
            const sweeperAction = findSweeperAction(resolvePkgDistPath(candidate))
            if (!sweeperAction) continue
            try {
                const res: any = await Promise.race([
                    pivot.hunt(sweeperAction, { src: repoRoot }),
                    new Promise((resolve) => setTimeout(() => resolve(null), 2000)),
                ])
                const rep = res?.asbBit?.dat
                if (rep && typeof rep.totalVaultBytes === 'number') {
                    usedBytes = rep.totalVaultBytes
                    if (
                        typeof rep.quotaCeilingBytes === 'number' &&
                        rep.quotaCeilingBytes > 0
                    ) {
                        ceilingBytes = rep.quotaCeilingBytes
                    }
                    break
                }
            } catch {
                // Pivot sweeper failed; continue checking others
            }
        }

        const lines = formatStorageHudLines(usedBytes, ceilingBytes)
        const cnsBit = await LIBRARY.hunt(CONSOLE_ACTION_LIBRARY.READ_CONSOLE, {
            idx: HUD_CONSOLE,
        })
        const logWidget = cnsBit?.cnsBit?.dat?.bit
        if (logWidget && Array.isArray(logWidget.logLines)) {
            logWidget.logLines = lines
            logWidget.setItems(logWidget.logLines)
            if (logWidget.screen) logWidget.screen.render()
        } else {
            for (const line of lines) {
                await LIBRARY.hunt(CONSOLE_ACTION_LIBRARY.UPDATE_CONSOLE, {
                    idx: HUD_CONSOLE,
                    src: line,
                })
            }
        }
    } catch {
        // Non-fatal: root menu remains functional if HUD fails to mount
    }
}

// 2. Post-Build Initialization Logic
const init = async () => {
    console.log('>> [INIT] Bootstrapping Terminal Orchestrator...')

    global.window = global as any
    ;(global as any).PIVOTS = (global as any).PIVOTS || {}

    const idx = options.separator
    if (idx) console.log(`   Targeting: ${idx}`)

    const libPath = path.resolve(import.meta.dirname, './dist/995.library')
    const existingPackages = getExistingPackages()

    try {
        const LIBRARY = require(path.join(libPath, 'hunt'))
        global.LIBRARY = LIBRARY
        ;(globalThis as any).LIBRARY = LIBRARY

        // Task 5.2: Thin delegation to 00.library.unit BOOT_SWITCHBOARD when requested
        // Keeps apps/995.library/995.library/** untouched while allowing unified boot.
        try {
            const BOOT_ACTION = '[Library action] Boot Switchboard'
            if (process.argv.includes('--boot-switchboard') || process.argv.includes('--headless')) {
                await LIBRARY.hunt(BOOT_ACTION, {
                    startDir: process.cwd(),
                    headless: process.argv.includes('--headless'),
                })
                if (process.argv.includes('--headless')) return
            }
        } catch {
            // Fall through to legacy schema-driven runner on boot harness absence
        }

        const LIBRARY_ACTION = require(
            path.join(libPath, '00.library.unit/library.action'),
        )

        await LIBRARY.hunt(LIBRARY_ACTION.INIT_LIBRARY, {
            val: 1,
            dat: null,
            src: null,
            idx: idx,
        })

        const identity = getRootIdentity()
        const CONSOLE_ACTION_LIBRARY = require(
            path.join(libPath, '83.console.unit/console.action'),
        )
        const cnsBit = await LIBRARY.hunt(CONSOLE_ACTION_LIBRARY.READ_CONSOLE, {
            idx: 'cns00',
        })
        const logWidget = cnsBit?.cnsBit?.dat?.bit
        if (logWidget && Array.isArray(logWidget.logLines)) {
            const libPkgPath = path.resolve(
                import.meta.dirname,
                './package.json',
            )
            const libPkg = fs.existsSync(libPkgPath)
                ? JSON.parse(fs.readFileSync(libPkgPath, 'utf8'))
                : { version: '1.0.12' }
            logWidget.logLines = [
                '-----------',
                `${identity.name} ${identity.version}`,
                `LIBRARY V${libPkg.version}`,
                '-----------',
            ]
            logWidget.setItems(logWidget.logLines)
            if (logWidget.screen) logWidget.screen.render()
        }

        const MENU_ACTION_LIBRARY = require(
            path.join(libPath, '98.menu.unit/menu.action'),
        )

        await new Promise((resolve) => setTimeout(resolve, 10))

        await LIBRARY.hunt(CONSOLE_ACTION_LIBRARY.UPDATE_CONSOLE, {
            idx: 'cns00',
            src: '>> [OK] Master Bus Initialized',
        })

        // 3. Dynamic Package Injection & Bus Wiring
        const packagesDist = path.resolve(
            import.meta.dirname,
            '../../packages/dist',
        )
        if (fs.existsSync(packagesDist)) {
            const distPkgJson = path.join(packagesDist, 'package.json')
            if (!fs.existsSync(distPkgJson)) {
                fs.writeFileSync(
                    distPkgJson,
                    JSON.stringify({ type: 'commonjs' }, null, 2),
                )
            }
        }

        for (const pkg of existingPackages) {
            try {
                let pkgDistPath = path.resolve(
                    import.meta.dirname,
                    `../../packages/dist/${pkg.name}`,
                )
                if (!fs.existsSync(pkgDistPath)) {
                    const localDist = path.resolve(
                        import.meta.dirname,
                        `../../packages/${pkg.name}/dist`,
                    )
                    if (fs.existsSync(localDist)) {
                        pkgDistPath = localDist
                    } else {
                        pkgDistPath = pkg.targetDir
                    }
                }

                const huntModulePath = path.join(pkgDistPath, 'hunt')
                const MODULE = require(huntModulePath)
                const instance = MODULE.default || MODULE

                // Inject into global namespace & central pivot registry
                ;(global as any)[pkg.globalKey] = instance
                ;(global as any).PIVOTS[pkg.name] = instance
                ;(global as any).PIVOTS[pkg.globalKey] = instance

                const menuActionPath = path.join(
                    pkgDistPath,
                    '98.menu.unit/menu.action',
                )
                if (
                    !fs.existsSync(menuActionPath + '.js') &&
                    !fs.existsSync(menuActionPath + '.ts') &&
                    !fs.existsSync(menuActionPath)
                ) {
                    // Headless pivot without visual menu unit
                    await LIBRARY.hunt(CONSOLE_ACTION_LIBRARY.UPDATE_CONSOLE, {
                        idx: 'cns00',
                        src: `>> [INFO] Mounted headless pivot: [${pkg.name}] as global.${pkg.globalKey}`,
                    })
                    continue
                }

                const MENU_ACTION = require(menuActionPath)

                // Mount sub-menu into root Blessed navigation
                await LIBRARY.hunt(MENU_ACTION_LIBRARY.ROUTE_MENU, {
                    idx: pkg.menuTitle,
                    src: pkg.menuDesc,
                    fnc: async () => {
                        await new Promise<void>((resolve) => {
                            ;(global as any)[pkg.globalKey].hunt(
                                MENU_ACTION.INIT_MENU,
                                {
                                    slv: resolve,
                                },
                            )
                        })
                        await mountRootStorageHud(
                            LIBRARY,
                            CONSOLE_ACTION_LIBRARY,
                            existingPackages,
                            path.resolve(import.meta.dirname, '../..'),
                        )
                        await LIBRARY.hunt(MENU_ACTION_LIBRARY.OPEN_MENU, {
                            src: '',
                        })
                    },
                })

                await LIBRARY.hunt(CONSOLE_ACTION_LIBRARY.UPDATE_CONSOLE, {
                    idx: 'cns00',
                    src: `>> [OK] Mounted UI Pivot: [${pkg.name}] -> ${pkg.menuTitle}`,
                })
            } catch (err: any) {
                await LIBRARY.hunt(CONSOLE_ACTION_LIBRARY.UPDATE_CONSOLE, {
                    idx: 'cns00',
                    src: `:: [WARN] Skipping pivot [${pkg.name}]: ${err.message}`,
                })
            }
        }

        // Discover & mount sibling fleet pivots across $FLEET_ROOT only when running in sovereign 995.library
        const activeRepoName = path.basename(
            path.resolve(import.meta.dirname, '../..'),
        )
        if (activeRepoName === '995.library') {
            try {
                await LIBRARY.hunt('[Library action] Discover Fleet Pivots', {
                    startDir: import.meta.dirname,
                    registerMenus: true,
                })
            } catch {
                // Fail-closed: continue with local pivots if fleet discovery encounters an error
            }
        }

        await LIBRARY.hunt(CONSOLE_ACTION_LIBRARY.UPDATE_CONSOLE, {
            idx: 'cns00',
            src: '>> [READY] Terminal Cockpit active',
        })
        await LIBRARY.hunt(CONSOLE_ACTION_LIBRARY.UPDATE_CONSOLE, {
            idx: 'cns00',
            src: ':: [KEYS] UP/DOWN or J/K: Navigate | ENTER: Select',
        })

        const repoRoot = path.resolve(import.meta.dirname, '../..')
        await mountRootStorageHud(
            LIBRARY,
            CONSOLE_ACTION_LIBRARY,
            existingPackages,
            repoRoot,
        )

        // Direct target dispatch if specified via -t / --separator (excluding default 'library')
        if (idx && idx.toLowerCase() !== 'library') {
            const target = existingPackages.find(
                (p) =>
                    p.name.toLowerCase() === idx.toLowerCase() ||
                    p.globalKey.toLowerCase() === idx.toLowerCase() ||
                    p.menuTitle.toLowerCase() === idx.toLowerCase() ||
                    p.name.endsWith(`.${idx.toLowerCase()}`) ||
                    p.name.split('.')[1]?.toLowerCase() === idx.toLowerCase(),
            )
            if (target) {
                let pkgDistPath = path.resolve(
                    import.meta.dirname,
                    `../../packages/dist/${target.name}`,
                )
                if (!fs.existsSync(pkgDistPath)) {
                    const localDist = path.resolve(
                        import.meta.dirname,
                        `../../packages/${target.name}/dist`,
                    )
                    if (fs.existsSync(localDist)) {
                        pkgDistPath = localDist
                    } else {
                        pkgDistPath = target.targetDir
                    }
                }
                const menuActionPath = path.join(
                    pkgDistPath,
                    '98.menu.unit/menu.action',
                )
                if (
                    fs.existsSync(menuActionPath + '.js') ||
                    fs.existsSync(menuActionPath + '.ts') ||
                    fs.existsSync(menuActionPath)
                ) {
                    const TARGET_ACTION = require(menuActionPath)
                    await (global as any)[target.globalKey].hunt(
                        TARGET_ACTION.INIT_MENU,
                        {
                            slv: async () => {
                                await LIBRARY.hunt(
                                    MENU_ACTION_LIBRARY.OPEN_MENU,
                                    { src: '' },
                                )
                            },
                        },
                    )
                    return
                }
            }
        }

        await LIBRARY.hunt(MENU_ACTION_LIBRARY.OPEN_MENU, { src: '' })
    } catch (err: any) {
        console.error(':: [FAIL] Terminal Runtime Panic:', err)
        process.exit(1)
    }
}

// 4. Main Build & Startup Pipeline
const main = async () => {
    try {
        const existingPackages = getExistingPackages()
        console.log(
            `>> [BUILD] Compiling ${existingPackages.length + 1} TypeScript References (tsc -b)...`,
        )
        const buildTargets = [
            '995.library',
            ...existingPackages.map((p) => `../../packages/${p.name}`),
        ].join(' ')

        const startTime = Date.now()
        const heartbeat = setInterval(() => {
            const elapsed = ((Date.now() - startTime) / 1000).toFixed(1)
            console.log(`>> [BUILD] Compiling references... (${elapsed}s elapsed)`)
        }, 3000)

        var { stdout, stderr } = await exec(`tsc -b ${buildTargets}`, {
            cwd: import.meta.dirname,
        })
        clearInterval(heartbeat)

        const totalElapsed = ((Date.now() - startTime) / 1000).toFixed(1)
        console.log(`>> [BUILD:OK] All references compiled in ${totalElapsed}s`)

        if (stdout) console.log(stdout)
        if (stderr) console.error(stderr)

        await init()
    } catch (err: any) {
        console.error(':: [FAIL] Build Failed:')
        console.error(err.stdout || err.message)
        process.exit(1)
    }
}

main()
