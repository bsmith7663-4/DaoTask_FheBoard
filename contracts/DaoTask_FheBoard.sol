pragma solidity ^0.8.24;

import { FHE, euint32, externalEuint32 } from "@fhevm/solidity/lib/FHE.sol";
import { ZamaEthereumConfig } from "@fhevm/solidity/config/ZamaConfig.sol";

contract DaoTask_FheBoard is ZamaEthereumConfig {
    
    struct Task {
        string title;                    
        euint32 encryptedContent;        
        uint256 rewardAmount;            
        uint256 deadline;                
        string skillRequirements;        
        address creator;                 
        uint256 timestamp;               
        uint32 decryptedContent; 
        bool isCompleted; 
    }
    

    mapping(string => Task) public tasks;
    
    string[] public taskIds;
    
    event TaskCreated(string indexed taskId, address indexed creator);
    event TaskCompleted(string indexed taskId, uint32 decryptedContent);
    
    constructor() ZamaEthereumConfig() {
    }
    
    function createTask(
        string calldata taskId,
        string calldata title,
        externalEuint32 encryptedContent,
        bytes calldata inputProof,
        uint256 rewardAmount,
        uint256 deadline,
        string calldata skillRequirements
    ) external {
        require(bytes(tasks[taskId].title).length == 0, "Task already exists");
        
        require(FHE.isInitialized(FHE.fromExternal(encryptedContent, inputProof)), "Invalid encrypted input");
        
        tasks[taskId] = Task({
            title: title,
            encryptedContent: FHE.fromExternal(encryptedContent, inputProof),
            rewardAmount: rewardAmount,
            deadline: deadline,
            skillRequirements: skillRequirements,
            creator: msg.sender,
            timestamp: block.timestamp,
            decryptedContent: 0,
            isCompleted: false
        });
        
        FHE.allowThis(tasks[taskId].encryptedContent);
        
        FHE.makePubliclyDecryptable(tasks[taskId].encryptedContent);
        
        taskIds.push(taskId);
        
        emit TaskCreated(taskId, msg.sender);
    }
    
    function completeTask(
        string calldata taskId, 
        bytes memory abiEncodedClearContent,
        bytes memory decryptionProof
    ) external {
        require(bytes(tasks[taskId].title).length > 0, "Task does not exist");
        require(!tasks[taskId].isCompleted, "Task already completed");
        
        bytes32[] memory cts = new bytes32[](1);
        cts[0] = FHE.toBytes32(tasks[taskId].encryptedContent);
        
        FHE.checkSignatures(cts, abiEncodedClearContent, decryptionProof);
        
        uint32 decodedContent = abi.decode(abiEncodedClearContent, (uint32));
        
        tasks[taskId].decryptedContent = decodedContent;
        tasks[taskId].isCompleted = true;
        
        emit TaskCompleted(taskId, decodedContent);
    }
    
    function getEncryptedContent(string calldata taskId) external view returns (euint32) {
        require(bytes(tasks[taskId].title).length > 0, "Task does not exist");
        return tasks[taskId].encryptedContent;
    }
    
    function getTask(string calldata taskId) external view returns (
        string memory title,
        uint256 rewardAmount,
        uint256 deadline,
        string memory skillRequirements,
        address creator,
        uint256 timestamp,
        bool isCompleted,
        uint32 decryptedContent
    ) {
        require(bytes(tasks[taskId].title).length > 0, "Task does not exist");
        Task storage task = tasks[taskId];
        
        return (
            task.title,
            task.rewardAmount,
            task.deadline,
            task.skillRequirements,
            task.creator,
            task.timestamp,
            task.isCompleted,
            task.decryptedContent
        );
    }
    
    function getAllTaskIds() external view returns (string[] memory) {
        return taskIds;
    }
    
    function isAvailable() public pure returns (bool) {
        return true;
    }
}