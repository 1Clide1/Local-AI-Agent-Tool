import { createSocket } from 'node:dgram';
import http, { type RequestListener, type Server } from 'node:http';
import os from 'node:os';
import { errorText } from '../../shared/errors.js';
import { networkOf, type Network } from './networkKind.js';

const LOOK_AGAIN_MS = 20_000;
/** Another Wi-Fi can give this computer the same address, so the kind of network is looked up again after this time. */
const KIND_MS = 2 * 60_000;
/** Networks at home and at work. Everything else would be the open internet. */
const HOME_NETWORK = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/;
/** Made by programs for virtual computers and tunnels. A phone cannot reach them. */
const VIRTUAL = /vethernet|virtual|vmware|vbox|docker|wsl|hyper-v|tailscale|zerotier|wireguard|^(utun|tun|tap|br-|veth)/i;

/** The address from which this computer reaches the internet. Only asks the system for the way there, and sends nothing. */
function usualAddress(): Promise<string | undefined> {
  return new Promise((resolve) => {
    const socket = createSocket('udp4');
    const finish = (address?: string) => {
      socket.close();
      resolve(address);
    };
    socket.once('error', () => finish());
    socket.connect(53, '1.1.1.1', () => finish(socket.address().address));
  });
}

/** The address of this computer on the Wi-Fi or cable at home, if there is one. */
export async function findAddress(networks = os.networkInterfaces(), usual = usualAddress): Promise<string | undefined> {
  const found = Object.entries(networks)
    .filter(([name]) => !VIRTUAL.test(name))
    .flatMap(([, addresses = []]) => addresses.filter((a) => a.family === 'IPv4' && !a.internal && HOME_NETWORK.test(a.address)).map((a) => a.address));
  const first = await usual();
  return found.find((address) => address === first) ?? found[0];
}

interface Options {
  port: number;
  /** The user turned it on. */
  isAllowed: () => boolean;
  find?: () => Promise<string | undefined>;
  kindOf?: (address: string) => Promise<Network>;
}

/**
 * A second entrance for phones on the same Wi-Fi. It only listens on the address of the home network, only while the user wants
 * it, and only for phones that scanned the QR code or know the password, because the app can read files and run commands.
 */
export class Wifi {
  address?: string;
  problem?: string;
  /** The name of a network that is not marked as private. The link stays closed there until the user allows it. */
  asksFor?: string;
  /** Allowed by the user until the app ends. In another café, the question comes again. */
  private allowed?: string;
  private known?: { address: string; network: Network; at: number };
  private server?: Server;
  private handler?: RequestListener;
  private timer?: NodeJS.Timeout;
  private work: Promise<void> = Promise.resolve();

  constructor(private readonly options: Options) {}

  get url(): string | undefined {
    return this.address && `http://${this.address}:${this.options.port}`;
  }

  /** From now on, requests go to the app. The address can change, so it is looked up now and then. */
  async start(handler: RequestListener): Promise<void> {
    this.handler = handler;
    this.timer = setInterval(() => void this.refresh(), LOOK_AGAIN_MS);
    this.timer.unref();
    await this.refresh();
  }

  /** The user wants the link on this network, although it is not private. */
  async allowHere(): Promise<void> {
    this.allowed = this.asksFor;
    await this.refresh();
  }

  private async networkAt(address: string): Promise<Network> {
    if (this.known?.address !== address || Date.now() - this.known.at > KIND_MS) this.known = { address, network: await (this.options.kindOf ?? networkOf)(address), at: Date.now() };
    return this.known.network;
  }

  /** Opens or closes the entrance, whichever fits the settings and the network now. */
  refresh(): Promise<void> {
    this.work = this.work.then(() => this.update()).catch((error: unknown) => {
      this.problem = errorText(error);
    });
    return this.work;
  }

  async stop(): Promise<void> {
    clearInterval(this.timer);
    this.handler = undefined;
    await this.refresh();
  }

  private async update(): Promise<void> {
    const { handler } = this;
    const isWanted = handler !== undefined && this.options.isAllowed();
    const found = isWanted ? await (this.options.find ?? findAddress)() : undefined;
    const network = found ? await this.networkAt(found) : undefined;
    this.asksFor = network && !network.isPrivate && network.name !== this.allowed ? network.name : undefined;
    const address = this.asksFor === undefined ? found : undefined;
    this.problem = isWanted && !found ? 'This computer is not connected to a Wi-Fi or home network.' : undefined;
    if (address === this.address) return;
    await this.close();
    if (!address || !handler) return;
    const server = http.createServer(handler);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(this.options.port, address, resolve);
    });
    this.server = server;
    this.address = address;
  }

  private async close(): Promise<void> {
    const { server } = this;
    this.server = undefined;
    this.address = undefined;
    if (!server) return;
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections();
    });
  }
}
