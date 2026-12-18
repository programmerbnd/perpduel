// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

interface IArenaLike {
    function claim() external;
    function claimable(address) external view returns (uint256);
    function sponsor(uint256 matchId, uint256 amount) external;
}

interface IERC20V {
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address) external view returns (uint256);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// @notice The flywheel. Money comes in from three places: a share of every match fee,
/// bot revenue, and token fee revenue. Money can only leave one way: into a match's prize pool.
/// There is no withdraw function.
contract PrizeVault {
    IERC20V public immutable token;
    IArenaLike public immutable arena;
    address public owner;
    mapping(address => bool) public isOperator; // can pick which matches get funded

    uint256 public totalDeposited; // via deposit(); match fees are counted in totalFromFees
    uint256 public totalFromFees;
    uint256 public totalFunded;

    event Deposited(address indexed from, uint256 amount, string source);
    event FeesCollected(uint256 amount);
    event Funded(uint256 indexed matchId, uint256 amount);
    event OperatorSet(address indexed operator, bool allowed);
    event OwnerSet(address indexed owner);

    error NotOwner();
    error NotOperator();
    error TransferFailed();

    constructor(IERC20V token_, IArenaLike arena_) {
        token = token_;
        arena = arena_;
        owner = msg.sender;
        isOperator[msg.sender] = true;
        token_.approve(address(arena_), type(uint256).max);
    }

    /// @notice Add money to the prize pool. `source` is a label for the books, e.g. "bot" or "token".
    function deposit(uint256 amount, string calldata source) external {
        if (!token.transferFrom(msg.sender, address(this), amount)) revert TransferFailed();
        totalDeposited += amount;
        emit Deposited(msg.sender, amount, source);
    }

    /// @notice Pull this vault's share of match fees out of the Arena. Anyone can call.
    function collect() public {
        uint256 amount = arena.claimable(address(this));
        if (amount == 0) return;
        arena.claim();
        totalFromFees += amount;
        emit FeesCollected(amount);
    }

    /// @notice Put vault money into a match's prize pool.
    function fund(uint256 matchId, uint256 amount) external {
        if (!isOperator[msg.sender]) revert NotOperator();
        collect();
        totalFunded += amount;
        arena.sponsor(matchId, amount);
        emit Funded(matchId, amount);
    }

    function balance() external view returns (uint256) {
        return token.balanceOf(address(this)) + arena.claimable(address(this));
    }

    function setOperator(address operator, bool allowed) external {
        if (msg.sender != owner) revert NotOwner();
        isOperator[operator] = allowed;
        emit OperatorSet(operator, allowed);
    }

    function setOwner(address owner_) external {
        if (msg.sender != owner) revert NotOwner();
        owner = owner_;
        emit OwnerSet(owner_);
    }
}
