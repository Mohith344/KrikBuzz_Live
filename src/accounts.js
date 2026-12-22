import {randomBytes, createHash, scrypt, timingSafeEqual} from 'node:crypto'
import {promisify} from 'node:util'

const derive = promisify(scrypt)
const random = () => randomBytes(32).toString('hex')
const digest = token => createHash('sha256').update(token).digest('hex')
const clean = value => typeof value==='string' ? value.trim() : ''

export async function accounts(query) {
  await query(`CREATE TABLE IF NOT EXISTS fans (
    id serial PRIMARY KEY, name text NOT NULL, email text UNIQUE NOT NULL,
    salt text NOT NULL, hash text NOT NULL, role text NOT NULL DEFAULT 'fan')`)
  await query(`CREATE TABLE IF NOT EXISTS sessions (
    token text PRIMARY KEY, fan int REFERENCES fans, expires timestamptz NOT NULL)`)
  await query(`CREATE TABLE IF NOT EXISTS predictions (
    fan int REFERENCES fans, loop int, innings int, over_no int, bucket text NOT NULL,
    points int, PRIMARY KEY(fan,loop,innings,over_no))`)

  async function authenticate(req,res) {
    const signup = req.path.endsWith('/signup')
    const {email:raw,name:input,password} = req.body || {}
    const email = clean(raw).toLowerCase(), name = clean(input)
    if (!/^\S+@\S+\.\S+$/.test(email) || email.length>254 ||
        typeof password!=='string' || password.length>256 || !password ||
        (signup && (!name || name.length>40 || password.length<8)))
      return res.status(400).json({error:'Enter valid details. Sign up with at least 8 password characters.'})
    let fan
    if (signup) {
      const salt = random()
      const hash = (await derive(password,salt,64)).toString('hex')
      ;[fan] = await query(`INSERT INTO fans(name,email,salt,hash) VALUES ($1,$2,$3,$4)
        ON CONFLICT DO NOTHING RETURNING *`,[name,email,salt,hash])
      if (!fan) return res.status(409).json({error:'Email already registered.'})
    } else {
      ;[fan] = await query('SELECT * FROM fans WHERE email=$1',[email])
      const hash = await derive(password,fan?.salt ?? random(),64)
      if (!fan || !timingSafeEqual(hash,Buffer.from(fan.hash,'hex')))
        return res.status(401).json({error:'Incorrect email or password.'})
    }
    const token = random()
    await query("INSERT INTO sessions VALUES ($1,$2,now()+interval '7 days')",[digest(token),fan.id])
    res.json({token,user:{id:fan.id,name:fan.name,role:fan.role}})
  }
  async function identify(req,res,next) {
    const token = /^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization)?.[1]
    if (token) {
      req.sessionHash = digest(token)
      ;[req.user] = await query(`SELECT id,name,role FROM fans JOIN sessions ON fan=id
        WHERE token=$1 AND expires>now()`,[req.sessionHash])
    }
    if (!req.user) return res.status(401).json({error:'Please sign in again.'})
    next()
  }
  return {authenticate,identify,
    logout:hash => query('DELETE FROM sessions WHERE token=$1',[hash]),
    history:id => query(`SELECT loop,innings,over_no AS "over",bucket,points FROM predictions
      WHERE fan=$1 ORDER BY loop DESC, innings DESC, over_no DESC LIMIT 12`,[id]),
    leaderboard:() => query(`SELECT id,name,sum(points)::int AS points FROM fans
      JOIN predictions ON fan=id WHERE points IS NOT NULL GROUP BY id ORDER BY points DESC,id LIMIT 50`)}
}
