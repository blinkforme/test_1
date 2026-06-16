const { printBattlePlayback, runDemoBattle } = require("./sample-battle");

async function main() {
    const { input, output } = runDemoBattle();

    await printBattlePlayback(input, output);
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
