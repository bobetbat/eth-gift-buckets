/** Every sentence the app shows. `ru.ts` must have the same shape, so a missing translation does not compile. */
export const en = {
  locale: "en_US",
  language: "Language",
  description: "Fill a bucket with crypto gifts and share one password. Each person claims the same amount.",
  giftDescription: "Open it with the password you were sent. It is free to claim.",
  titles: { create: "New bucket", manage: "Manage bucket", gift: "You have a gift" },
  notFound: {
    title: "This page does not exist",
    text: "If someone sent you a gift, check the link and try again.",
  },

  about: (dollars: string) => `about ${dollars}`,
  under: (dollars: string) => `under ${dollars}`,
  unitsOf: (address: string) => `units of ${address}`,

  copied: "Copied",
  copyFailed: "Select and copy it",
  copyPassword: "Copy password",
  giftPassword: "Gift password",
  checkingPassword: "Checking the password",
  switchTo: (network: string) => `Switch to ${network}`,
  confirmInWallet: "Confirm in your wallet",
  claimedOf: (claimed: number, total: number) => `${claimed} of ${total} claimed`,
  giftsClaimedOf: (claimed: number, total: number) => `${claimed} of ${total} gifts claimed`,
  left: (amount: string) => `${amount} left`,
  bucket: (id: bigint) => `Bucket ${id}`,
  status: { open: "Open", claimed: "All claimed", withdrawn: "Withdrawn" },

  menu: {
    label: "Menu",
    home: "Gift Buckets, my buckets",
    network: "Network",
    testnet: "Sepolia testnet",
    notes: { main: "Real money", local: "Only on this computer", test: "For practice, worth nothing" },
    wallet: "Wallet",
    disconnect: "Disconnect wallet",
    testNotice: "Test network. Nothing here has real value.",
  },

  connect: {
    button: "Connect wallet",
    waitingForApp: "Waiting for MetaMask",
    waiting: "Check your wallet…",
    approve: "Approve the connection in MetaMask, then come back to this page.",
    openApp: "Open MetaMask",
    getApp: "Get MetaMask",
    didNotOpen:
      "MetaMask did not open, so it may not be on this phone. Get the free app and create a wallet. Write down the recovery phrase it gives you, and never share it. Then come back to this page.",
    newHere: "New to MetaMask?",
    install: "Install the free app",
    thenCreate: "and create a wallet first. Write down the recovery phrase it gives you, and never share it.",
    noWallet: "No wallet found in this browser. Install",
    thenReload: ", then reload this page.",
  },

  intro: {
    home: "Give crypto to people who have never used it",
    homeText:
      "Fill a bucket with equal gifts, then share its link and password. Whatever nobody claims, you can take back.",
    create: "Connect your wallet to make a bucket",
    manage: "Connect your wallet to manage this bucket",
  },

  list: {
    title: "My buckets",
    create: "New bucket",
    failed: "Your buckets could not be loaded. Your funds are not affected.",
    retry: "Load again",
    first: "Make your first bucket",
    firstText: (example: string) =>
      `Pick a token, how many gifts to give and how much goes in each one. For example, 5 gifts of ${example}.`,
  },

  create: {
    title: "New bucket",
    token: "Token",
    balance: (amount: string) => `You have ${amount}.`,
    tokenHint: (symbol: string) =>
      `People will need a little ETH later to send ${symbol} on. ETH is easier for a first gift.`,
    count: "Number of gifts",
    countError: (max: number) => `Enter a number from 1 to ${max}.`,
    amount: "Amount in each gift",
    amountError: (decimals: number) => `Enter an amount above zero with up to ${decimals} decimals, like 1.5 or 1000.`,
    tooMuch: (balance: string) => `That is more than the ${balance} in your wallet.`,
    noFeeEth: "You need a little more ETH in your wallet to cover the claim fees.",
    next: "Continue",

    summary: "Bucket summary",
    total: "Gifts total",
    gifts: (count: number, amount?: string) =>
      `${count} ${count === 1 ? "gift" : "gifts"}${amount ? ` of ${amount}` : ""}, one per wallet`,
    fees: (amount: string) => `+ ${amount} for claim fees`,
    feesText: "This lets people claim without owning any ETH. You can take back what is not used.",
    networkFee: "Your wallet also shows its own network fee before you confirm.",

    saveTitle: "Save the gift password",
    saveText: "Everyone uses this password to claim. It cannot be recovered or changed, so keep a copy before you pay.",
    another: "Make a different one",
    warning:
      "Anyone with the password can claim, and one person could use several wallets. Only share it with people you trust.",
    saved: "I have saved the password",
    submit: "Create bucket",
    back: "Change gifts",

    steps: {
      switch: (network: string) => `Switch to ${network} in your wallet`,
      password: "Preparing the password",
      clear: (symbol: string) => `Clear the old ${symbol} approval in your wallet`,
      approve: (amount: string) => `Step 1 of 2: approve ${amount} in your wallet`,
      approving: "Waiting for the approval to go through",
      pay: (amount: string, fees: string) => `Confirm ${amount} plus ${fees} for claim fees in your wallet`,
      payAfterApproval: (amount: string, fees: string) =>
        `Step 2 of 2: Confirm ${amount} plus ${fees} for claim fees in your wallet`,
      filling: "Filling your bucket",
    },

    checking: "We are still checking your payment",
    sent: "Your wallet sent it, but we could not confirm it yet.",
    maybeSent: "We could not tell whether your wallet sent it.",
    keepBelow: "Keep the password below, because it opens the bucket once the payment goes through.",
    keepSaved: "Keep the password you saved, because it opens the bucket once the payment goes through.",
    checkAgain: "Check again",
    restartText:
      "Only start again if your wallet shows that this payment failed or was cancelled. Otherwise you could pay twice.",
    restart: "It failed, start again",
  },

  manage: {
    notYours: "This bucket is not in your list",
    notYoursText: "Only the wallet that created a bucket can manage it. Check that the right wallet is connected.",
    seeMine: "See my buckets",
    back: "My buckets",
    progress: "Progress",
    withdrawTitle: "Take back what is left",
    withdrawText: (amount: string) =>
      `This closes the bucket for good. ${amount} returns to your wallet and nobody else can claim.`,
    withdraw: (amount: string) => `Withdraw ${amount}`,
    withdrawing: "Withdrawing",
    keepOpen: "Keep it open",
    close: "Close and withdraw",

    feesTitle: "Claim fees",
    feesHeld: (amount: string) => `${amount} is set aside to pay the network fee when people claim.`,
    feesUnused: (amount: string) => `${amount} was not used. Enter the gift password to send it back to your wallet.`,
    feesLow: "This may not cover the gifts that are left.",
    addFees: (amount: string) => `Add ${amount}`,
    addingFees: "Adding fees",
    returnFees: "Return unused fees",
    returningFees: "Returning the fees",

    shareTitle: "Share this gift",
    shareText: "Send the link and the password in separate messages.",
    qr: "QR code for the gift link",
    copyLink: "Copy link",
    passwordShown: "Shown until you close this tab.",
    passwordGone: "Use the password you saved. This site does not keep a copy.",

    claimedBy: "Claimed by",
    nobody: "Nobody yet. Wallets appear here as people claim.",
    claimsFailed: "The list of wallets could not be loaded. The count above is still correct.",
  },

  gift: {
    title: "You have a gift",
    brokenLink: "This gift link does not work",
    brokenLinkText: "Ask the person who sent it to check the link.",
    missing: "We could not find this gift",
    failed: "Your gift could not be loaded",
    failedText: "The connection dropped or the network is busy. Keep this page open, it will try again by itself.",
    tryAgain: "Try again",
    closed: "This gift is closed",
    closedText: "The person who made it has taken it back.",
    gone: "All the gifts are gone",
    goneText: "Every gift in this bucket has been claimed.",

    connect: "Connect your wallet",
    connectText: "Your gift goes straight to it. Next, you enter the password.",
    connected: "Connected:",
    disconnect: "Disconnect",
    show: "Show",
    hide: "Hide",
    showPassword: "Show password",
    hidePassword: "Hide password",
    passwordHelp: "The six words you were sent.",
    claim: "Claim gift",
    sending: "Sending your gift",
    sendingText: "This usually takes under a minute. Keep this page open.",
    checkingArrival: "Checking whether your gift arrived",
    confirm: "Confirm in MetaMask",
    feesEmpty:
      "The money set aside for network fees has run out. Ask the person who sent this to add more, or pay the fee from your own wallet.",
    feesSlow:
      "This is taking longer than usual. Your gift may still arrive, so reload this page in a few minutes to check. You can also pay the fee from your own wallet.",
    payFee: "Pay the fee and claim",
    neverType: "Never type your wallet's secret recovery phrase here. This page only needs the gift password.",

    yours: (amount: string) => `${amount} is yours`,
    already: "You already claimed this gift",
    sentTo: (wallet: string) => `Sent to your wallet, ${wallet}`,
    seeIt: "Open MetaMask to see it.",
    seeToken: (symbol: string) => `If ${symbol} does not show up, look for it under your tokens.`,
    keepSafe: "Keep it safe.",
    keepSafeText:
      "MetaMask gives you a secret recovery phrase. Write it on paper. Anyone who asks you for it is trying to steal from you.",
    seeTransfer: "See the transfer on Etherscan",
    otherWallet: "Use a different wallet",

    getWallet: "First, get a wallet",
    getWalletText: "MetaMask is a free app that holds your gift.",
    install: "Install MetaMask and create a wallet",
    installText: "Write down the recovery phrase it gives you. Never share it.",
    comeBack: "Come back to this page",
    comeBackText: "Reload it once your wallet is ready.",
    reload: "Reload this page",
  },

  errors: {
    // The contract's own errors, by name.
    AlreadyClaimed: "This wallet has already claimed a gift from this bucket.",
    BucketEmpty: "Every gift in this bucket has been claimed.",
    BucketClosed: "The creator has closed this bucket.",
    UnknownBucket: "This gift does not exist. Check the link you were sent.",
    WrongPassword: "That password does not match this gift. Check it and try again.",
    InvalidRecipient: "This wallet address cannot receive the gift.",
    NotCreator: "Only the wallet that created this bucket can withdraw from it.",
    UnsupportedToken: "This token is not supported.",

    declined: "You declined the request in your wallet.",
    notEnoughEth: "Your wallet does not have enough ETH for this and the network fee.",
    walletChanged:
      "Your wallet changed to a different account, so the bucket was not created. Check which one is connected, then try again.",
    unknown: "Something went wrong. Check your connection, then try again.",
    noWallet: "No wallet was found in this browser. Install MetaMask first.",
    noAnswer: "MetaMask did not answer. Tap Connect wallet to try again.",
    sixWords: "The password has six words. Check that you have all of them.",
    giftNotSent: "The gift was not sent. Please try again.",
    wrongBucketPassword: "That password does not match this bucket.",
    unconfirmed:
      "Your transaction was sent, but we could not confirm it yet. Check your wallet's activity before you try again.",
    cancelled: "That transaction was cancelled in your wallet.",
    rejected: "The network rejected that transaction. Please try again.",
    tooLittleLeft: "What is left is less than the network fee to send it.",
  },
};
