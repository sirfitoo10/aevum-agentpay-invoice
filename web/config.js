// AgentPay deployment config. Point these at YOUR deployment before serving.
// Aevum testnet values are pre-filled for the token; contract addresses and the
// deploy block must be set after running script/Deploy.s.sol (see README).
window.AGENTPAY_CONFIG = {
  chainId: 44005,
  chainName: "Aevum Testnet",
  rpcUrl: "https://rpc-test.qday.info",
  explorerUrl: "https://explorer-test.qday.info",
  decimals: 6,
  token: "0x456569838f1d43009A91ebA4263147Afd7233483", // tUSD8 on Aevum testnet
  registry: "0x0000000000000000000000000000000000000000", // TODO after deploy
  checkout: "0x0000000000000000000000000000000000000000", // TODO after deploy
  vault: "0x0000000000000000000000000000000000000000", // TODO after deploy
  deployBlock: 0n,
};
