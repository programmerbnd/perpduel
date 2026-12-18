// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// @notice On-chain clan registry. One clan per address. The Arena records clan-war results here.
contract Clans {
    struct Clan {
        string name;
        address leader;
        bool open; // anyone can join; otherwise the leader must invite
        uint32 members;
        uint32 wins;
        uint32 losses;
        uint32 draws;
    }

    uint32 public constant MAX_MEMBERS = 50;

    address public owner;
    address public arena;
    uint256 public clanCount;

    mapping(uint256 => Clan) public clans; // ids start at 1
    mapping(address => uint256) public clanOf; // 0 = no clan
    mapping(bytes32 => uint256) public clanByName; // keccak of lowercased name
    mapping(uint256 => mapping(address => bool)) public invited;

    event ClanCreated(uint256 indexed clanId, string name, address indexed leader, bool open);
    event Joined(uint256 indexed clanId, address indexed member);
    event Left(uint256 indexed clanId, address indexed member);
    event Invited(uint256 indexed clanId, address indexed member);
    event LeaderChanged(uint256 indexed clanId, address indexed leader);
    event OpenSet(uint256 indexed clanId, bool open);
    event ResultRecorded(uint256 indexed clanId, uint8 result); // 0 loss, 1 win, 2 draw
    event ArenaSet(address indexed arena);

    error NotOwner();
    error NotLeader();
    error NotArena();
    error BadName();
    error NameTaken();
    error AlreadyInClan();
    error NotInClan();
    error NoSuchClan();
    error NotInvited();
    error ClanFull();
    error LeaderMustHandOver();
    error NotMember();

    constructor() {
        owner = msg.sender;
    }

    function setArena(address arena_) external {
        if (msg.sender != owner) revert NotOwner();
        arena = arena_;
        emit ArenaSet(arena_);
    }

    /// @dev Names are 3-20 chars of a-z, 0-9 and underscore, so they are unique without case tricks.
    function _nameKey(string calldata name) private pure returns (bytes32) {
        bytes calldata b = bytes(name);
        if (b.length < 3 || b.length > 20) revert BadName();
        for (uint256 i = 0; i < b.length; i++) {
            bytes1 c = b[i];
            bool ok = (c >= 0x61 && c <= 0x7a) || (c >= 0x30 && c <= 0x39) || c == 0x5f;
            if (!ok) revert BadName();
        }
        return keccak256(b);
    }

    function create(string calldata name, bool open) external returns (uint256 clanId) {
        if (clanOf[msg.sender] != 0) revert AlreadyInClan();
        bytes32 k = _nameKey(name);
        if (clanByName[k] != 0) revert NameTaken();
        clanId = ++clanCount;
        clans[clanId] = Clan(name, msg.sender, open, 1, 0, 0, 0);
        clanByName[k] = clanId;
        clanOf[msg.sender] = clanId;
        emit ClanCreated(clanId, name, msg.sender, open);
        emit Joined(clanId, msg.sender);
    }

    function invite(address member) external {
        uint256 clanId = clanOf[msg.sender];
        if (clanId == 0 || clans[clanId].leader != msg.sender) revert NotLeader();
        invited[clanId][member] = true;
        emit Invited(clanId, member);
    }

    function join(uint256 clanId) external {
        Clan storage c = clans[clanId];
        if (c.leader == address(0)) revert NoSuchClan();
        if (clanOf[msg.sender] != 0) revert AlreadyInClan();
        if (!c.open && !invited[clanId][msg.sender]) revert NotInvited();
        if (c.members >= MAX_MEMBERS) revert ClanFull();
        invited[clanId][msg.sender] = false;
        c.members += 1;
        clanOf[msg.sender] = clanId;
        emit Joined(clanId, msg.sender);
    }

    function leave() external {
        uint256 clanId = clanOf[msg.sender];
        if (clanId == 0) revert NotInClan();
        Clan storage c = clans[clanId];
        // A leader can only leave as the last member; otherwise hand over first.
        if (c.leader == msg.sender && c.members > 1) revert LeaderMustHandOver();
        _remove(clanId, msg.sender);
    }

    function kick(address member) external {
        uint256 clanId = clanOf[msg.sender];
        if (clanId == 0 || clans[clanId].leader != msg.sender) revert NotLeader();
        if (clanOf[member] != clanId || member == msg.sender) revert NotMember();
        _remove(clanId, member);
    }

    function setLeader(address newLeader) external {
        uint256 clanId = clanOf[msg.sender];
        if (clanId == 0 || clans[clanId].leader != msg.sender) revert NotLeader();
        if (clanOf[newLeader] != clanId) revert NotMember();
        clans[clanId].leader = newLeader;
        emit LeaderChanged(clanId, newLeader);
    }

    function setOpen(bool open) external {
        uint256 clanId = clanOf[msg.sender];
        if (clanId == 0 || clans[clanId].leader != msg.sender) revert NotLeader();
        clans[clanId].open = open;
        emit OpenSet(clanId, open);
    }

    /// @param result 0 loss, 1 win, 2 draw
    function recordResult(uint256 clanId, uint8 result) external {
        if (msg.sender != arena) revert NotArena();
        Clan storage c = clans[clanId];
        if (result == 1) c.wins += 1;
        else if (result == 0) c.losses += 1;
        else c.draws += 1;
        emit ResultRecorded(clanId, result);
    }

    function _remove(uint256 clanId, address member) private {
        Clan storage c = clans[clanId];
        c.members -= 1;
        clanOf[member] = 0;
        emit Left(clanId, member);
        if (c.members == 0) {
            // Empty clan: free the name and retire the id.
            delete clanByName[keccak256(bytes(c.name))];
            c.leader = address(0);
        }
    }
}
