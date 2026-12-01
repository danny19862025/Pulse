const PLATFORM_TOKEN =
  process.platform === 'win32'
    ? 'Windows NT 10.0; Win64; x64'
    : process.platform === 'darwin'
      ? 'Macintosh; Intel Mac OS X 10_15_7'
      : 'X11; Linux x86_64';

const CHROME_VERSION = process.versions.chrome || '134.0.0.0';
const CHROME_MAJOR = CHROME_VERSION.split('.')[0] || '134';
const CHROME_UA = `Mozilla/5.0 (${PLATFORM_TOKEN}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${CHROME_VERSION} Safari/537.36`;
const CHROME_SEC_CH_UA = `"Chromium";v="${CHROME_MAJOR}", "Google Chrome";v="${CHROME_MAJOR}", "Not-A.Brand";v="99"`;

module.exports = {
  CHROME_VERSION,
  CHROME_MAJOR,
  CHROME_UA,
  CHROME_SEC_CH_UA,
};
