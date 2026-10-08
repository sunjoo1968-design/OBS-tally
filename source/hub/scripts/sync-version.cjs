const fs = require('fs'); const path = require('path');
const root = path.resolve(__dirname, '..');
const {version} = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
fs.writeFileSync(path.join(root, 'src/app-version.json'), JSON.stringify({version}) + '\n');
